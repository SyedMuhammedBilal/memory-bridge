# memory-bridge

TypeScript CLI + agent skill (`@syedbielal/membridge`) for moving, syncing, diffing, and linting agent memory across tool adapters (Claude Code, Grok Bot, Antigravity, ...).

## Verify
- `npm run typecheck`
- `npm run build`
- `npm test` (builds, compiles tests, runs `node --test`)

No lint script exists; typecheck is the static gate.

## Judgment files
- `.agents/skills/design-principles/SKILL.md` — invariants and tradeoffs
- `.agents/skills/project-goals/SKILL.md` — priorities and verification bars
- `.agents/skills/code-review/SKILL.md` — review bar

## Notes
- Adapters live in `src/`; tests in `tests/`. `dist/` is build output.
- Mechanics belong in types and tests, not here.
