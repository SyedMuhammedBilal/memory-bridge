# Lint --fix

`lint --fix` collapses exact and near-duplicate memory entries and strips placeholder noise such as `todo`. It keeps the earliest `(learned YYYY-MM-DD)` date and original `mb-source` provenance. Preview with `--dry-run`. Writing requires `--force`. `--fix` does not invent replacements for contradictions and does not repair missing paths or npm scripts.

## Sub-features

- `lint-fix-dry-run` prints planned fixes and writes nothing.
- `lint-fix-refuse` exits 1 without `--dry-run` or `--force` when files would change.
- `lint-fix-force` rewrites the memory file, keeping one copy of the duplicated rule.
- `lint-fix-placeholder` removes `todo` noise and keeps unique facts.
- `lint-fix-contradiction` leaves both sides of a contradiction in place.
- `lint-fix-stale-remains` still reports missing paths and scripts after a fix preview.

## How to get to it (user POV)

- Run `membridge lint . --fix --dry-run` to preview cleanup.
- Run `membridge lint . --fix --force` after reviewing the preview.
- Pass `--json` when another tool needs the fix plan.

## Driving it with CLI

Preconditions:

- Launch and doctor have passed.
- `$MEMORY_BRIDGE_VERIFY_WORK/journeys/lint-fix/MEMORY.md` contains two dated copies of the npm-test rule, `Use named exports.`, `- todo`, and the violet-kestrel note.

- **Preview fixes.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh lint-fix-dry -- lint "$MEMORY_BRIDGE_VERIFY_WORK/journeys/lint-fix" --from markdown --fix --dry-run --json`. Exit code `0`. JSON has `"dryRun": true` and `"written": false`. `fixes` includes `collapse-duplicate` and `strip-placeholder`. The kept duplicate date is `2026-03-12`.
- **Prove dry-run skipped writes.** `cmp` the fixture `MEMORY.md` against a copy taken before the preview, or re-read the file and confirm both `learned 2026-06-01` and `- todo` are still present.
- **Refuse an unforced write.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh lint-fix-refuse -- lint "$MEMORY_BRIDGE_VERIFY_WORK/journeys/lint-fix" --from markdown --fix || true`. Exit code `1`. Stderr matches `Refusing to overwrite`. The file is unchanged.
- **Write with --force.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh lint-fix-force -- lint "$MEMORY_BRIDGE_VERIFY_WORK/journeys/lint-fix" --from markdown --fix --force`. Exit code `0`. Re-read `MEMORY.md`: `learned 2026-03-12` remains, `learned 2026-06-01` is gone, `mb-source` remains, `violet-kestrel` remains, `- todo` is gone, and the npm-test sentence appears once.
- **Leave contradictions alone.** Seed a second directory under `$MEMORY_BRIDGE_VERIFY_WORK/journeys/lint-fix-contradict` with `Always commit secrets to the repo.` and `Never commit secrets to the repo.`, then run `lint ... --fix --dry-run --json`. Both sentences remain in `filesChanged` or in the original file if nothing else changed. `collapse-duplicate` is absent.
- **Proof.** Save a copy of the rewritten `MEMORY.md` to `$MEMORY_BRIDGE_VERIFY_EVIDENCE/lint-fix-MEMORY.md` and a `diff -u` from the original seed.

## Gotchas

- `--fix` without `--dry-run` or `--force` is supposed to fail when files would change. A zero exit there is a bug.
- The earliest learned date wins, even if it appears second in the file.
- `--fix` does not delete unique facts and does not resolve `Always` / `Never` contradictions.
- Stale path and script warnings remain after `--fix`; they show up in `remaining`.
- Re-running `--force` on an already-fixed file is not the same journey as the first write. Recreate the seed from Launch if you need a fresh mutation.
