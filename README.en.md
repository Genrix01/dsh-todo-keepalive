# dsh-todo-keepalive

<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green?style=flat-square" alt="MIT license"></a>

An always-visible **step checklist** for DeepSeekRuntime (DSH): while the AI works, a card above the input box shows how many steps are done and which one is running.

[中文](./README.md)

## What it looks like

```text
Task 2/4                  done 2 · running 1 · pending 1

✓  Check local environment
●  Analyse the core modules        ← the step running now
○  Write the scheduling logic
○  Run the tests
```

Expanded by default — no clicking.

## The problem it fixes

DSH's built-in checklist has two flaws:

1. **It does not survive a turn.** The moment you press enter, the list is cleared, so you almost never see it.
2. **It is collapsed by default.** Even when it exists, it is one thin line you have to open.

With this plugin the list stays on screen, stays expanded, and survives every new turn.

## Install

**Option 1 — the UI (recommended)**

1. Sidebar → **Plugins**
2. **Add plugin** → type `dsh-todo-keepalive` → install
3. Enable it
4. **Refresh the page** (`Ctrl+Shift+R`) — without this you still see the old UI

**Option 2 — CLI**

```powershell
dsh plugin add dsh-todo-keepalive
```

Then refresh the page as well.

## Installed it, but there is no checklist?

**The checklist is written by the AI, not by this plugin.** The plugin only keeps an existing list alive and expanded; it never invents one, because an invented list is fake progress.

So you need both:

- a **multi-step task** (e.g. "change three files and run the tests"), not a one-line question;
- the AI deciding to write the steps first. Most models do on multi-step work, but not always.

If the AI starts changing things and never writes a list, the plugin **nudges it once** per session. On by default; see below to turn it off.

## Optional settings

| Variable | Default | Meaning |
|---|---|---|
| `TODO_KEEPALIVE_ENFORCE` | on | `0` disables the nudge |
| `TODO_KEEPALIVE_MIN_CALLS` | 6 | tool calls before nudging |
| `TODO_KEEPALIVE_REQUIRE_WRITE` | on | `0` also nudges read-only sessions |

Set them as environment variables before starting DSH.

## How it works

(for people reading the code)

DSH clears the checklist at the start of every turn. The plugin writes the previous list back at that exact moment, and replaces the built-in collapsed panel with an expanded card.

About 400 lines, no third-party dependencies.

## Known limits

- Three states only: pending, running, done. No "failed" or "skipped" — that is DSH's own model.
- The card sits **above the input box**, not inside the transcript.
- UI text is Chinese only.
- Plan text is stored locally in `~/.dsh/todo-keepalive/state.json` (plain text).

## Uninstall

Disable and remove it from the Plugins page. For a manual install, delete the `todo-keepalive` entry from the profile's `cordis.patch.yml` and remove `~/.dsh/todo-keepalive`.

## License

[MIT](./LICENSE) © 2026 Genrix01

Use it however you like — commercial use, modification and redistribution are all fine; just keep the copyright notice. Full text in [LICENSE](./LICENSE).
