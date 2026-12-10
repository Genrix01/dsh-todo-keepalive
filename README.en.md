# dsh-todo-keepalive

A DeepSeekRuntime (DSH) plugin that keeps the todo checklist alive across turns, renders it **expanded by default**, and nudges a session that starts real work without ever writing a plan.

[中文](./README.md)

## The two problems it fixes

1. **The projection is cleared every turn.** `@deepseek-ai/dsh-tool-todo` registers a `todos` projection with this rule:

   ```js
   if (event.type === 'todo/write') return event.data.todos
   if (event.type === 'turn/start') return null   // ← cleared on every new turn
   ```

   So the checklist above the composer only survives from "the model wrote it" until "you press send". By the time you look, it is already gone.

2. **The built-in panel is collapsed by default** (`useState(true)` in the shipped bundle), so even a live plan shows as one thin line.

## What it does

**Host half (`index.js`)**

- remembers the last `todo/write` payload per session and re-appends it once at the start of each turn — a session event, not a tool call, so the transcript gains no rows and the model sees nothing;
- memory is file-backed (`~/.dsh/todo-keepalive/state.json`), so HMR reloads, profile recomposes and app restarts do not lose it;
- a fully completed plan is dropped instead of being resurrected forever;
- keeps at most 50 sessions (LRU).

**Nudge half (`enforce`, on by default)**

A session that has run ≥6 successful top-level tool calls, at least one of them non-read-only, and has never written a plan, receives **one** `notice` message before its next step. Read-only investigation is never nudged. It **never writes the plan itself** — a plan invented by a plugin is fake progress.

**Client half (`client.js`)**

- registers the same `conversation.input.dock` slot with the same `id: 'todo'` at `priority: -1`, which shadows the built-in collapsed panel instead of duplicating it;
- renders an expanded card: header `任务 N/M` plus per-status counts, then one row per step with ✓ / ● (pulsing) / ○;
- all sizes in `em` and all surfaces from DSH design tokens (`--dsh-composer-*`, `--dsw-*`), so it follows the theme's font size and aligns with the composer instead of floating off to one side;
- `aria-expanded`, a screen-reader status word per row, and no pulsing under `prefers-reduced-motion`.

## Install

```powershell
# from npm (recommended)
dsh plugin add dsh-todo-keepalive

# or from a git checkout / local folder
dsh plugin add https://github.com/<you>/dsh-todo-keepalive
```

Manual install (what the command does under the hood):

```yaml
# ~/.dsh/profiles/<profile>/cordis.patch.yml
- insert:
    - id: todo-keepalive
      name: dsh-todo-keepalive
```

```powershell
New-Item -ItemType Junction `
  -Path "$env:USERPROFILE\.dsh\profiles\desktop\node_modules\dsh-todo-keepalive" `
  -Target "<this folder>"
```

Profiles with HMR enabled reload the patch live. **The client half needs one browser refresh** (`Ctrl+Shift+R`).

## Configuration

Environment variables (set them before launching DSH):

| Variable | Default | Meaning |
|---|---|---|
| `TODO_KEEPALIVE_ENFORCE` | `on` | `0` disables the nudge |
| `TODO_KEEPALIVE_MIN_CALLS` | `6` | tool calls before nudging |
| `TODO_KEEPALIVE_REQUIRE_WRITE` | `on` | `0` also nudges read-only sessions |
| `DSH_TODO_KEEPALIVE_DIR` | `~/.dsh/todo-keepalive` | state + trace directory (tests use it) |

## Companion: a global checklist discipline

The plugin makes an existing plan visible and persistent; it does not make a model *want* a plan. Pair it with a user-global instruction file so every workspace (including future ones) inherits the habit — DSH loads `$DSH_HOME/AGENTS.md` before the project chain:

```markdown
**必须建清单**（满足任一即建）：
- 用户一次提出 3 条以上不同要求；
- 需要交付 2 个以上产物（文件、报告、补丁）；
- 预计要读多个文件才能决定怎么改。

**判断依据是任务本身，不是你能不能一把梭。**
```

## Tests

```bash
node test.mjs
```

13 assertions covering: persistence, one restore per turn, reload survival, finished-plan drop, LRU cap, nudge once after real work, no nudge for read-only work, no nudge after a plan exists, and read-only sessions never aborting a step.

## Known limits

- three states only (`pending` / `in_progress` / `completed`); `skipped` / `failed` are the host schema's, not ours;
- the card lives above the composer, not inline in the transcript — that needs a change in `ui-conversation` itself;
- UI strings are Chinese only;
- plan text is written to `~/.dsh/todo-keepalive/state.json` (local, plaintext).

## License

MIT
