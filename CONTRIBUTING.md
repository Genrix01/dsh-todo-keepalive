# Contributing

Thanks for trying this out.

## Before a PR

```bash
node test.mjs          # 13 assertions, no dependencies
node --check index.js  # host half
node --check client.js # client half
```

Please keep both halves dependency-free: the host half may import Node built-ins only, the client half may `require('react')` and nothing else. The plugin is loaded from a user profile directory, so bare imports of `@deepseek-ai/*` packages do **not** resolve there.

## Design rules

- **Never invent a plan.** The plugin may replay a plan the model wrote; it must not author one. A plugin-authored checklist is fake progress and reviewers will reject it.
- **Never grow the transcript for cosmetic reasons.** Restores are `todo/write` session events, not tool calls; nudges are capped at one per session.
- **Fail soft.** Every hook is wrapped so a plugin bug cannot break the agent loop.
- **Follow the theme.** No hardcoded colors or pixel sizes in the client half; use `--dsw-*` / `--dsh-composer-*` tokens.

## Reporting a bug

Include: DSH version, the output of `~/.dsh/todo-keepalive/trace.log` (it records every restore, drop and nudge), and whether the transcript contains an `更新任务清单` row (that tells us whether the model wrote a plan at all).
