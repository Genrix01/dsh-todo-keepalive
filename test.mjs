import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DIR = mkdtempSync(join(tmpdir(), 'tk-'))
process.env.DSH_TODO_KEEPALIVE_DIR = DIR

const handlers = new Map()
const ctx = { on: (type, fn) => { handlers.set(type, fn) } }
const { name, inject, apply } = await import('./index.js')
apply(ctx)

assert.equal(name, 'todo-keepalive')
assert.deepEqual(inject, [])
assert.ok(handlers.has('session/event') && handlers.has('agent/pre-step'))

const sessionEvent = handlers.get('session/event')
const preStep = handlers.get('agent/pre-step')

const appended = []
const session = { header: { id: 's1' }, append: (type, data) => { appended.push([type, data]); return { type, data } } }
const payload = { agent: { session } }
const next = async () => ({ kind: 'proceed', messages: [] })

const plan = [
  { content: '检查本地环境与依赖', status: 'completed' },
  { content: '分析核心模块与接口', status: 'in_progress' },
  { content: '输出最终变更报告', status: 'pending' },
]

// Turn 1: nothing remembered yet, a write seeds the memory (and the file).
sessionEvent(session, { type: 'turn/start' })
sessionEvent(session, { type: 'todo/write', data: { todos: plan } })
assert.equal(appended.length, 0, 'a write must not trigger a restore')
const onDisk = JSON.parse(readFileSync(join(DIR, 'state.json'), 'utf8'))
assert.deepEqual(onDisk.s1, plan, 'the plan must be persisted')

// Turn 2: the shipped projection cleared; the first step restores the plan once.
sessionEvent(session, { type: 'turn/start' })
const decision = await preStep(payload, next)
assert.deepEqual(decision, { kind: 'proceed', messages: [] }, 'next() result must pass through')
assert.equal(appended.length, 1)
assert.deepEqual(appended[0][1].todos, plan)

// Later steps of the same turn must not restore again.
await preStep(payload, next)
await preStep(payload, next)
assert.equal(appended.length, 1, 'one restore per turn')

// A plugin reload starts with empty memory but must reload the file.
const reloadedHandlers = new Map()
const ctx2 = { on: (type, fn) => { reloadedHandlers.set(type, fn) } }
const mod2 = await import('./index.js?v=2')
mod2.apply(ctx2)
const restored = []
const session2 = { header: { id: 's1' }, append: (type, data) => { restored.push(data) } }
reloadedHandlers.get('session/event')(session2, { type: 'turn/start' })
await reloadedHandlers.get('agent/pre-step')({ agent: { session: session2 } }, next)
assert.equal(restored.length, 1, 'memory must survive a reload')
assert.deepEqual(restored[0].todos, plan)

// A session that never wrote a plan restores nothing.
const silent = { header: { id: 'other' }, append: () => { throw new Error('must not append') } }
await preStep({ agent: { session: silent } }, next)

// A read-only session must not abort the step.
const readOnly = { header: { id: 's2' }, append: () => { throw new Error('read-only') } }
sessionEvent(readOnly, { type: 'turn/start' })
sessionEvent(readOnly, { type: 'todo/write', data: { todos: plan } })
sessionEvent(readOnly, { type: 'turn/start' })
assert.deepEqual(await preStep({ agent: { session: readOnly } }, next), { kind: 'proceed', messages: [] })

// A fully completed plan must not hang over later turns.
const finished = { header: { id: 's3' }, append: () => { throw new Error('must not append') } }
const doneList = plan.map(item => ({ content: item.content, status: 'completed' }))
sessionEvent(finished, { type: 'turn/start' })
sessionEvent(finished, { type: 'todo/write', data: { todos: doneList } })
sessionEvent(finished, { type: 'turn/start' })
assert.deepEqual(await preStep({ agent: { session: finished } }, next), { kind: 'proceed', messages: [] })
const afterDrop = JSON.parse(readFileSync(join(DIR, 'state.json'), 'utf8'))
assert.equal(afterDrop.s3, undefined, 'a finished plan is dropped, not resurrected')

// The store is capped so the state file cannot grow without bound.
for (let n = 0; n < 60; n++) {
  const s = { header: { id: 'bulk-' + n }, append: () => {} }
  sessionEvent(s, { type: 'todo/write', data: { todos: plan } })
}
const capped = JSON.parse(readFileSync(join(DIR, 'state.json'), 'utf8'))
assert.ok(Object.keys(capped).length <= 50, 'store must stay capped, got ' + Object.keys(capped).length)

// ---- enforce: nudge a session that works without ever writing a plan ----
const toolsResult = handlers.get('tools/result')
assert.ok(toolsResult, 'tools/result handler must be registered')

function toolCall(session, toolName, parent) {
  toolsResult({ name: toolName, agent: { session }, parent }, { isError: false })
}

const busy = { header: { id: 'nudge-1' }, append: () => {} }
sessionEvent(busy, { type: 'turn/start' })
for (let n = 0; n < 3; n++) toolCall(busy, 'read')
assert.equal((await preStep({ agent: { session: busy } }, next)).messages.length, 0, 'read-only work is not nudged')
toolCall(busy, 'edit')
toolCall(busy, 'read')
toolCall(busy, 'read')
const nudged = await preStep({ agent: { session: busy } }, next)
assert.equal(nudged.messages.length, 1, 'six calls including a write must nudge once')
assert.equal(nudged.messages[0].role, 'user')
assert.equal(nudged.messages[0].source.kind, 'plugin:dsh-todo-keepalive')
assert.equal((await preStep({ agent: { session: busy } }, next)).messages.length, 0, 'nudge is once per session')

const planned = { header: { id: 'nudge-2' }, append: () => {} }
sessionEvent(planned, { type: 'turn/start' })
sessionEvent(planned, { type: 'todo/write', data: { todos: plan } })
for (let n = 0; n < 8; n++) toolCall(planned, 'edit')
assert.equal((await preStep({ agent: { session: planned } }, next)).messages.length, 0, 'a session that planned is never nudged')

console.log('ok — persisted, once per turn, reload-proof, finished plans dropped, store capped, nudge fires once after real work')
