# memory-bridge verification map

This directory is the maintained source for verifying the user-facing `membridge` CLI. Read this index before driving, then use the matching feature file as the recipe.

The CLI has no `init` or `status` subcommand. Discovery is `detect`, `inspect`, `diff`, and `list-adapters`.

## Baseline preconditions

- Launch with `.cursor/skills/verify-memory-bridge/scripts/launch.sh` so `npm run build` has produced `dist/cli.js`.
- Source the printed `run.env`. Drive only inside `$MEMORY_BRIDGE_VERIFY_WORK` with `HOME=$MEMORY_BRIDGE_VERIFY_HOME`.
- Copied samples live at `$MEMORY_BRIDGE_VERIFY_WORK/fixtures/<adapter>`.
- Seeded mutation fixtures live at `$MEMORY_BRIDGE_VERIFY_WORK/journeys/`.
- Run `.cursor/skills/verify-memory-bridge/scripts/doctor.sh` and require a pass.
- Never drive a binary that doctor did not accept. Never write into the repo checkout or the real user home.

## Driving conventions

- Start every recipe from the launched fixture state unless its preconditions say otherwise.
- Invoke the compiled CLI through `drive.sh` so transcripts land in the evidence directory.
- Treat every command as literal. Keep quoted flags unchanged.
- Prefer `--json` when a later assertion needs structured fields.
- After a mutation, re-read the written files. After a `--dry-run`, prove the filesystem did not change.
- Restore or recreate journey fixtures before repeating a mutation. Do not remove proof artifacts during cleanup.

## Proof and skip reporting

- Capture the user action and the resulting state, not only the final stdout.
- CLI proof includes the command, stdout, stderr, and exit code.
- Mutation proof includes a second read of the written files.
- Record the feature ID and entry point used with every artifact.
- Report an unreachable path with the attempted command and the unmet precondition.
- Do not report a skipped entry point as verified through a different path.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order.

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with CLI` starts with `Preconditions:` and uses labeled bullets that pair each user action with an exact command and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

Keep implementation details out of the map. Name only user paths, stable handles, required state, commands, and observable proof.

## Features

- [Lint memory](./lint.md) covers duplicates, stale facts, missing file paths, missing npm scripts, `--strict`, `--json`, and `--format github`.
- [Lint --fix](./lint-fix.md) covers dry-run preview, overwrite refusal, `--force` writes, and leftover stale-reference warnings.
- [Convert adapters](./convert.md) covers dry-run preview, writing a new tree, and overwrite protection.
- [Sync memory](./sync.md) covers dry-run, merge writes, overwrite refusal, and `--fail-on-conflict`.
- [Detect, inspect, and diff](./detect.md) covers format discovery, inspect summaries, adapter listing, and pairwise diff.
