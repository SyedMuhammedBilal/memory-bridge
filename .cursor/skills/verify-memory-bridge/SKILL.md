---
name: verify-memory-bridge
description: Drive the memory-bridge membridge CLI (detect, inspect, convert, diff, sync, lint, list-adapters) from a built checkout in an isolated temp directory. Use when verifying CLI behavior, lint findings including missing paths and npm scripts, lint --fix, adapter conversion, or sync writes without mutating the repo or the user home directory.
---

# Verify memory-bridge

This skill proves `memory-bridge` (`@syedbielal/membridge`, binary `membridge`) on the real compiled CLI. The user surface is a short-lived Node CLI. There is no `init` or `status` subcommand. Primary commands are `detect`, `inspect`, `convert`, `diff`, `sync`, `lint`, and `list-adapters`.

Read `features/README.md` before driving, then follow the matching feature file. Write the generated skill for a cold reader: use the commands below literally.

Repo root is the checkout that contains `package.json` and `src/cli.ts`. Helpers live in `.cursor/skills/verify-memory-bridge/scripts/` and are executable.

## Launch

`membridge` is short-lived. Launch means install/build once, then start each drive as its own isolated process. Do not keep a server alive.

From the repo root:

```bash
.cursor/skills/verify-memory-bridge/scripts/launch.sh
```

That helper:

1. Runs `npm ci` when `node_modules/typescript/bin/tsc` is missing (`npm install` if there is no lockfile).
2. Runs `npm run build`, which compiles `src/` to `dist/cli.js` via `scripts/build.mjs`.
3. Creates an isolated work directory `/tmp/memory-bridge-verify-$RUN_ID` with its own `HOME`, copies `examples/` into `$WORK/fixtures`, and seeds journey fixtures under `$WORK/journeys`.
4. Creates the evidence directory `/tmp/memory-bridge-verify-evidence/$RUN_ID`, which cleanup never deletes.
5. Writes `run.env` and prints the export commands.

Ready means `dist/cli.js` exists and `node dist/cli.js --help` exits 0. After launch, source the printed env:

```bash
set -a
source /tmp/memory-bridge-verify-evidence/<RUN_ID>/run.env
set +a
```

Manual equivalent, if you cannot use the helper:

```bash
npm ci
npm run build
export MEMORY_BRIDGE_VERIFY_RUN="$(date -u +%Y%m%dT%H%M%SZ)-$$"
export MEMORY_BRIDGE_VERIFY_WORK="/tmp/memory-bridge-verify-${MEMORY_BRIDGE_VERIFY_RUN}"
export MEMORY_BRIDGE_VERIFY_EVIDENCE="/tmp/memory-bridge-verify-evidence/${MEMORY_BRIDGE_VERIFY_RUN}"
export MEMORY_BRIDGE_VERIFY_HOME="${MEMORY_BRIDGE_VERIFY_WORK}/home"
mkdir -p "$MEMORY_BRIDGE_VERIFY_HOME" "$MEMORY_BRIDGE_VERIFY_WORK/tmp" "$MEMORY_BRIDGE_VERIFY_EVIDENCE"
```

Isolation rules:

- Drive with `cwd=$MEMORY_BRIDGE_VERIFY_WORK` and `HOME=$MEMORY_BRIDGE_VERIFY_HOME`.
- Pass fixture paths under the work directory. Read-only copies of `examples/` live at `$MEMORY_BRIDGE_VERIFY_WORK/fixtures`.
- Write convert/sync/`lint --fix` output only under the work directory.
- Never run mutating commands against the repo checkout, `examples/`, or the real user home.
- Two verification runs can proceed side by side because each launch gets a unique `$RUN_ID`. Do not reuse another run's work directory.

Teardown is Cleanup, below. There is no process to kill after a drive; each CLI invocation exits on its own.

## Doctor

Run this read-only check before driving, and again whenever a drive looks wrong:

```bash
.cursor/skills/verify-memory-bridge/scripts/doctor.sh
```

Doctor confirms:

- `dist/cli.js` exists and is executable.
- `node dist/cli.js --version` equals `package.json` `version` (currently `0.5.1`).
- `--help` exits 0 and lists `lint`, `sync`, and `convert`.
- `list-adapters --json` includes `claude-code` and `grok-bot`.
- The isolated work directory exists and `HOME` points at the run's fake home.

Doctor checks that the work directory exists before creating any isolated `HOME` or `TMPDIR` paths. After Cleanup, `doctor.sh` must fail with `isolated work directory missing` and must not recreate the work directory.

Doctor writes `$MEMORY_BRIDGE_VERIFY_EVIDENCE/doctor.txt`. If doctor fails, do not drive. Rebuild with Launch, then doctor again.

Manual equivalent:

```bash
test -x dist/cli.js
test "$(node dist/cli.js --version)" = "$(node -p "require('./package.json').version")"
node dist/cli.js --help
node dist/cli.js list-adapters --json
```

Run those from the isolated work directory with the isolated `HOME` when checking a launched run. Version and help themselves do not write files.

## Drive

Use the compiled binary, not `npx @syedbielal/membridge` and not TypeScript sources. The helper records stdout, stderr, and the exit code:

```bash
.cursor/skills/verify-memory-bridge/scripts/drive.sh <artifact-stem> -- <membridge args...>
```

`drive.sh` runs `node "$MEMORY_BRIDGE_VERIFY_CLI" ...` with `cwd` and `HOME` isolated. It exits with the CLI exit code. For journeys that must fail (`lint --strict` on warnings, `sync --fail-on-conflict`), capture the transcript and assert the expected non-zero code from `<stem>.meta.txt`.

Manual equivalent:

```bash
cd "$MEMORY_BRIDGE_VERIFY_WORK"
HOME="$MEMORY_BRIDGE_VERIFY_HOME" node "$MEMORY_BRIDGE_VERIFY_CLI" --help
```

Real user journeys (full recipes are in `features/`):

```bash
# Discover formats in the copied Claude Code sample
.cursor/skills/verify-memory-bridge/scripts/drive.sh detect-claude -- \
  detect "$MEMORY_BRIDGE_VERIFY_WORK/fixtures/claude-code" --json

# Lint the seeded fixture: duplicates, missing `src/gone.ts`, missing `npm run missing-script`
.cursor/skills/verify-memory-bridge/scripts/drive.sh lint-json -- \
  lint "$MEMORY_BRIDGE_VERIFY_WORK/journeys/lint" --from markdown --json

# --strict must exit 1 on those warnings
.cursor/skills/verify-memory-bridge/scripts/drive.sh lint-strict -- \
  lint "$MEMORY_BRIDGE_VERIFY_WORK/journeys/lint" --from markdown --strict || true

# Preview lint --fix; files must stay unchanged
.cursor/skills/verify-memory-bridge/scripts/drive.sh lint-fix-dry -- \
  lint "$MEMORY_BRIDGE_VERIFY_WORK/journeys/lint-fix" --from markdown --fix --dry-run --json

# Convert Grok Bot memory to Cursor rules
.cursor/skills/verify-memory-bridge/scripts/drive.sh convert-cursor -- \
  convert --from grok-bot --to cursor \
  --input "$MEMORY_BRIDGE_VERIFY_WORK/fixtures/grok-bot" \
  --output "$MEMORY_BRIDGE_VERIFY_WORK/journeys/convert-out"

# Dry-run sync, then write into a missing target
.cursor/skills/verify-memory-bridge/scripts/drive.sh sync-dry -- \
  sync --source "$MEMORY_BRIDGE_VERIFY_WORK/journeys/sync-source" \
  --target "$MEMORY_BRIDGE_VERIFY_WORK/journeys/sync-target" \
  --from markdown --to grok-bot --dry-run
```

`--from` can be omitted on `inspect` and `convert` when detection has a single winner. `lint` without `--from` reads every strong tool format in the path. Convert and sync refuse to overwrite unless `--force` is passed. `lint --fix` writes only with `--force`. `sync --fail-on-conflict` exits 1 and writes nothing even if `--force` is also passed.

## Evidence

Save proof under `/tmp/memory-bridge-verify-evidence/$RUN_ID`. That directory is outside the git checkout and survives Cleanup.

For every drive, keep:

- The command, isolated cwd/HOME, stdout, stderr, and exit code (`drive.sh` writes `<stem>.transcript.txt`, `<stem>.stdout`, `<stem>.stderr`, `<stem>.meta.txt`).
- Parsed JSON when the journey used `--json` or `--format json`.
- GitHub workflow lines when the journey used `--format github`.
- A before/after copy or `diff -u` of any file the CLI wrote (`lint --fix --force`, `convert --output`, `sync` without `--dry-run`).
- Proof that `--dry-run` wrote nothing: the target path is still missing or the original bytes are unchanged.

Proof standards:

- Exercise the real CLI path a user would run. Do not call adapter internals.
- Capture the action and the resulting state. A successful convert is not proved until the output files exist and contain the source facts.
- Observe dry-run by checking the filesystem, not by trusting the flag name.
- Record the feature file and artifact stem with the transcript.

Launch, doctor, and cleanup also write `launch.txt`, `doctor.txt`, and `cleanup.txt` into the evidence directory.

## Cleanup

```bash
.cursor/skills/verify-memory-bridge/scripts/cleanup.sh
```

Cleanup deletes only `/tmp/memory-bridge-verify-$RUN_ID`. It leaves `/tmp/memory-bridge-verify-evidence/$RUN_ID` in place. After cleanup, confirm:

```bash
test ! -d "$MEMORY_BRIDGE_VERIFY_WORK"
test -d "$MEMORY_BRIDGE_VERIFY_EVIDENCE"
ls "$MEMORY_BRIDGE_VERIFY_EVIDENCE"
```

Do not delete evidence as part of verification. Do not `rm -rf` the repo, `examples/`, or `$HOME` of the real user. Do not kill processes by name; this CLI does not leave a daemon.

If a drive fails, still run Cleanup so the work directory does not linger. Keep the failed transcripts.

## Helpers

All helpers are executable. Invoke them from the repo root:

| Helper | Invocation |
| --- | --- |
| Launch | `.cursor/skills/verify-memory-bridge/scripts/launch.sh` |
| Doctor | `.cursor/skills/verify-memory-bridge/scripts/doctor.sh` |
| Drive | `.cursor/skills/verify-memory-bridge/scripts/drive.sh <artifact-stem> -- <membridge args...>` |
| Cleanup | `.cursor/skills/verify-memory-bridge/scripts/cleanup.sh` |

`scripts/common.sh` is sourced by the other helpers. Do not execute it.

`drive.sh` requires a launched run (`run.env` in the evidence directory, or `/tmp/memory-bridge-verify-current.env` from the latest launch). Artifact stems may contain only letters, digits, `.`, `_`, and `-`.
