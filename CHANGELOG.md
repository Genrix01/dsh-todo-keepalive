# Changelog

## 0.2.1

- client: align with the composer using DSH design tokens (`--dsh-composer-*`, `--dsw-*`) instead of a hardcoded `max-width`; theme-aware surfaces and label colors.

## 0.2.0

- client: default-expanded checklist card that shadows the built-in collapsed dock.
- host: file-backed memory (`state.json`), so reloads and restarts no longer empty the docks.
- host: fully completed plans are dropped instead of being resurrected; store capped at 50 sessions.

## 0.1.0

- host: re-append the last `todo/write` payload once per turn, so the checklist survives `turn/start` clearing.
- tests: persistence, one restore per turn, reload survival.
