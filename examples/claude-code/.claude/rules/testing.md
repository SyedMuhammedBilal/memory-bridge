---
paths:
  - "src/**/*.ts"
  - "tests/**/*.ts"
---

# Testing

- Put unit tests next to the module they cover.
- Use `node:test`. Do not introduce Jest.
- A failing test is a blocker; do not skip it to land a change.
