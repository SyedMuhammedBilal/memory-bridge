---
name: project-goals
description: Priority order and verification bars for memory-bridge.
---

# Project goals

## Priority order
1. Adapter accuracy: output matches the target tool's real format.
2. Safe, non-destructive defaults.
3. Clean CI: Node 20 and 22, Ubuntu and Windows (paths, line endings).
4. Clear CLI output: actionable messages, stable exit codes.

## Bars
- Each adapter change has a test against a real fixture.
- `npm run typecheck`, `npm run build`, `npm test` pass.
- Prove it on the real artifact: run the CLI, not only unit tests.
