/**
 * todo-keepalive — keep the last plan alive across turn boundaries, and nudge a
 * session that starts real work without ever writing a plan.
 *
 * Restore half: the shipped `todos` projection clears on `turn/start`, so the
 * composer todo dock empties the moment the user replies and the session shows
 * no progress until the model happens to call `todo_write` again. This plugin
 * remembers the last written list per session and re-appends it once at the
 * start of each turn. A restore is a byte-equal replay of the last `todo/write`
 * payload, appended as a session event (not a tool call), so the transcript
 * gains no rows and the model sees no change.
 *
 * Nudge half (`enforce`, default on): a session that has already run N tool
 * calls, at least one of them modifying something, and still has never written
 * a plan, gets one `notice` message in the step it is about to enter. It never
 * writes the plan itself — a plan the plugin invents is fake progress; the
 * model has to author it. Read-only investigations never get nudged, so asking
 * a question does not cost a checklist.
 *
 * Memory is file-backed: a plugin reload (HMR, profile recompose, restart)
 * starts a fresh module instance, and without the file every reload would
 * clear the docks until the model happened to write again.
 *
 * Environment knobs:
 *   TODO_KEEPALIVE_ENFORCE=0     disable the nudge
 *   TODO_KEEPALIVE_MIN_CALLS=6   tool calls before nudging
 *   TODO_KEEPALIVE_REQUIRE_WRITE=0  allow nudging read-only sessions too
 */

import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const name = 'todo-keepalive'

/** @type {string[]} */
export const inject = []

const DIR = process.env.DSH_TODO_KEEPALIVE_DIR || join(homedir(), '.dsh', 'todo-keepalive')
const STATE_FILE = join(DIR, 'state.json')
const TRACE = join(DIR, 'trace.log')

const ENFORCE = !/^(0|false|no|off)$/i.test(String(process.env.TODO_KEEPALIVE_ENFORCE ?? 'on'))
const MIN_CALLS = Number.parseInt(String(process.env.TODO_KEEPALIVE_MIN_CALLS ?? '6'), 10) || 6
const REQUIRE_WRITE = !/^(0|false|no|off)$/i.test(String(process.env.TODO_KEEPALIVE_REQUIRE_WRITE ?? 'on'))

/** Tools that only read; a session doing just these has not started work. */
const READ_ONLY = new Set([
  'read', 'read_image', 'glob', 'grep', 'web_search', 'web_fetch',
  'list_agents', 'list_subagent_models', 'job_list', 'job_output',
  'ask_user_question', 'todo_write', 'todo',
])

const NUDGE_SOURCE = 'plugin:dsh-todo-keepalive'
const NUDGE_TEXT = [
  '[todo-keepalive] 这个会话已经执行了多次工具调用并改动过内容，但还没有建立任务清单。',
  '按全局纪律：可拆成多步的实施类任务，应当在动手前先 todo_write 列出 3–9 项可验收步骤，',
  '之后每完成一步更新状态。如果这件事确实只有一两步，忽略本条即可，不必为了响应提醒而造清单。',
].join('')

/** Last written list per session id. */
const LISTS = new Map()
/** Whether this turn already restored, so one turn restores at most once. */
const RESTORED = new WeakMap()
/** Completed non-todo tool calls per session. */
const CALLS = new WeakMap()
/** Whether the session modified anything yet. */
const WROTE = new WeakMap()
/** Whether the session ever wrote a plan. */
const SAW_TODO = new WeakMap()
/** Whether the session already got its one nudge. */
const NUDGED = new WeakMap()

function trace(line) {
  try {
    mkdirSync(DIR, { recursive: true })
    appendFileSync(TRACE, new Date().toISOString() + ' ' + line + '\n')
  } catch {}
}

try {
  const raw = JSON.parse(readFileSync(STATE_FILE, 'utf8'))
  for (const [id, todos] of Object.entries(raw)) {
    if (Array.isArray(todos) && todos.length > 0) LISTS.set(id, todos)
  }
} catch {}

function persist() {
  try {
    mkdirSync(DIR, { recursive: true })
    writeFileSync(STATE_FILE, JSON.stringify(Object.fromEntries(LISTS)))
  } catch (error) {
    trace('persist failed: ' + String(error))
  }
}

function sessionIdOf(session) {
  const id = session?.header?.id ?? session?.id
  return typeof id === 'string' ? id : undefined
}

function nudgeMessage() {
  return Object.freeze({
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text: NUDGE_TEXT }],
    source: { kind: NUDGE_SOURCE, form: 'notice', summary: '任务清单提醒' },
  })
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 */
export function apply(ctx) {
  trace('apply, remembered sessions: ' + LISTS.size + ', enforce=' + ENFORCE)

  ctx.on('session/event', (session, event) => {
    if (session === undefined || event === undefined) return
    if (event.type === 'turn/start') {
      RESTORED.set(session, false)
      return
    }
    if (event.type !== 'todo/write') return
    const todos = event.data?.todos
    if (!Array.isArray(todos) || todos.length === 0) return
    SAW_TODO.set(session, true)
    const id = sessionIdOf(session)
    if (id === undefined) return
    LISTS.delete(id)
    LISTS.set(id, todos)
    while (LISTS.size > 50) LISTS.delete(LISTS.keys().next().value)
    persist()
  })

  ctx.on('tools/result', (exec, result) => {
    const session = exec?.agent?.session
    if (session === undefined) return
    const toolName = typeof exec.name === 'string' ? exec.name : ''
    if (toolName === 'todo_write') {
      SAW_TODO.set(session, true)
      return
    }
    if (exec.parent !== undefined) return
    if (result?.isError === true) return
    CALLS.set(session, (CALLS.get(session) ?? 0) + 1)
    if (!READ_ONLY.has(toolName)) WROTE.set(session, true)
  })

  ctx.on('agent/pre-step', async (payload, next) => {
    const session = payload?.agent?.session

    // Restore before the step assembles, so the dock shows the plan up front.
    if (session !== undefined && RESTORED.get(session) !== true) {
      const id = sessionIdOf(session)
      const todos = id === undefined ? undefined : LISTS.get(id)
      if (Array.isArray(todos) && todos.length > 0 && todos.every(item => item.status === 'completed')) {
        LISTS.delete(id)
        persist()
        trace('dropped finished plan for ' + id)
        RESTORED.set(session, true)
      } else if (Array.isArray(todos) && todos.length > 0) {
        RESTORED.set(session, true)
        try {
          session.append('todo/write', { todos })
          trace('restored ' + todos.length + ' for ' + id)
        } catch (error) {
          trace('restore failed: ' + String(error))
        }
      }
    }

    const decision = await next()

    try {
      if (!ENFORCE || session === undefined) return decision
      if (NUDGED.get(session) === true || SAW_TODO.get(session) === true) return decision
      if ((CALLS.get(session) ?? 0) < MIN_CALLS) return decision
      if (REQUIRE_WRITE && WROTE.get(session) !== true) return decision
      if (!decision || !Array.isArray(decision.messages)) return decision
      NUDGED.set(session, true)
      trace('nudged ' + (sessionIdOf(session) ?? '?') + ' after ' + CALLS.get(session) + ' calls')
      return { ...decision, messages: [...decision.messages, nudgeMessage()] }
    } catch {
      // A cosmetic nudge must never break the loop it tries to improve.
      return decision
    }
  })
}
