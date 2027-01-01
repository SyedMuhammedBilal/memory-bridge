# Lint memory

Lint audits a memory tree for duplicate or contradictory entries, stale or undated facts, vague placeholders, backticked repo paths that no longer exist, and `npm run` / `pnpm run` / `yarn run` scripts missing from `package.json`. `--strict` turns warnings into a failing exit. `--json` and `--format github` change the report shape.

## Sub-features

- `lint-text` prints a human report with finding codes and source files.
- `lint-json` emits the same findings as JSON; `--json` aliases `--format json`.
- `lint-strict` exits 1 when any warning is present; info findings alone still exit 0.
- `lint-stale-path` warns when a backticked path such as `src/gone.ts` is missing.
- `lint-stale-script` warns when `npm run missing-script` is absent from `package.json`.
- `lint-github` emits `::warning` / `::notice` workflow commands.
- `lint-stale-days` flags dated entries whose age is at least `--stale-days`.

## How to get to it (user POV)

- Run `npx @syedbielal/membridge lint .` in a project.
- Run `membridge lint <path> --from <adapter>` after installing the CLI.
- Run `membridge lint <path> --json` or `--strict` in CI.
- Use the Memory Bridge Lint GitHub Action, which calls `lint --format github`.

## Driving it with CLI

Preconditions:

- Launch and doctor have passed.
- `$MEMORY_BRIDGE_VERIFY_WORK/journeys/lint` contains `MEMORY.md`, `package.json` with `test` and `build` scripts, and `src/cli.ts`.
- `$MEMORY_BRIDGE_VERIFY_WORK/fixtures/grok-bot/memory.md` is the copied Grok Bot sample.

- **Audit the seeded fixture as JSON.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh lint-json -- lint "$MEMORY_BRIDGE_VERIFY_WORK/journeys/lint" --from markdown --json`. Exit code `0`. Stdout parses as JSON. Findings include `code` `duplicate`, and `code` `stale` messages `Missing path "src/gone.ts"` and `Missing package.json script "missing-script"`. `src/cli.ts` is not reported missing.
- **Fail CI on warnings.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh lint-strict -- lint "$MEMORY_BRIDGE_VERIFY_WORK/journeys/lint" --from markdown --strict || true`. Exit code `1`. Stdout still lists the warnings.
- **Keep info-only samples successful under --strict.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh lint-grok-strict -- lint "$MEMORY_BRIDGE_VERIFY_WORK/fixtures/grok-bot" --from grok-bot --strict`. Exit code `0` when the sample only has info findings such as `undated`. If a future sample adds a warning, record that change; do not weaken `--strict`.
- **Emit GitHub annotations.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh lint-github -- lint "$MEMORY_BRIDGE_VERIFY_WORK/journeys/lint" --from markdown --format github`. Exit code `0`. Stdout contains `::warning` lines for the duplicate and stale findings.
- **Reject a bad --stale-days value.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh lint-stale-bad -- lint "$MEMORY_BRIDGE_VERIFY_WORK/fixtures/grok-bot" --from grok-bot --stale-days soon || true`. Exit code `1`. Stderr mentions `--stale-days`.
- **Proof.** Copy `lint-json.stdout` and `lint-strict.meta.txt` are already in the evidence directory. Confirm `lint-json.stdout` contains both stale messages and that `MEMORY.md` in the lint fixture is unchanged.

## Gotchas

- `lint` without `--from` reads every strong tool format in the directory. Pass `--from markdown` for the seeded `MEMORY.md` fixture.
- Missing-path checks look at backticked tokens. Unquoted `src/gone.ts` is not a path finding.
- Script checks run only when the lint root has a readable `package.json`. `npm test` without `run` is ignored. `npm run <name>` placeholders are ignored.
- `--strict` ignores info findings. A clean `--strict` run on `examples/grok-bot` does not prove duplicate detection.
- `--fix` is a different journey. This file covers read-only lint.
- Findings include `source.path`. Assert `MEMORY.md` for the seeded fixture.
