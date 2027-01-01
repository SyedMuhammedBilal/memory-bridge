#!/usr/bin/env bash
# Build the compiled membridge CLI and create an isolated verification workspace.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "$SCRIPT_DIR/common.sh"

cd "$VERIFY_REPO_ROOT"

if [[ ! -x "$VERIFY_REPO_ROOT/node_modules/typescript/bin/tsc" ]]; then
  if [[ -f "$VERIFY_REPO_ROOT/package-lock.json" ]]; then
    npm ci
  else
    npm install
  fi
fi

npm run build

if [[ ! -f "$VERIFY_CLI" ]]; then
  verify_die "npm run build did not produce dist/cli.js"
fi

RUN_ID="${MEMORY_BRIDGE_VERIFY_RUN:-$(date -u +%Y%m%dT%H%M%SZ)-$$}"
WORK_DIR="/tmp/memory-bridge-verify-${RUN_ID}"
EVIDENCE_DIR="/tmp/memory-bridge-verify-evidence/${RUN_ID}"
HOME_DIR="${WORK_DIR}/home"

if [[ -e "$WORK_DIR" ]]; then
  verify_die "work directory already exists: $WORK_DIR"
fi

mkdir -p \
  "$WORK_DIR/tmp" \
  "$HOME_DIR" \
  "$WORK_DIR/fixtures" \
  "$WORK_DIR/journeys/lint" \
  "$WORK_DIR/journeys/lint-fix" \
  "$WORK_DIR/journeys/sync-source" \
  "$WORK_DIR/journeys/sync-target" \
  "$WORK_DIR/journeys/sync-conflict-source" \
  "$WORK_DIR/journeys/sync-conflict-target" \
  "$WORK_DIR/journeys/convert-out" \
  "$EVIDENCE_DIR"

cp -a "$VERIFY_REPO_ROOT/examples/." "$WORK_DIR/fixtures/"

cat > "$WORK_DIR/journeys/lint/package.json" <<'EOF'
{
  "name": "lint-fixture",
  "private": true,
  "scripts": {
    "test": "node --test",
    "build": "tsc"
  }
}
EOF

mkdir -p "$WORK_DIR/journeys/lint/src"
printf 'export {};\n' > "$WORK_DIR/journeys/lint/src/cli.ts"

cat > "$WORK_DIR/journeys/lint/MEMORY.md" <<'EOF'
# Memory

## Behavior

- Always run npm test before opening a pull request.
- Always run npm test before opening a pull request.
- Edit `src/gone.ts` before release.
- Run `npm run missing-script` in CI.
- Keep `src/cli.ts` as the CLI entry.
EOF

cat > "$WORK_DIR/journeys/lint-fix/MEMORY.md" <<'EOF'
# Memory

## Behavior

- (learned 2026-06-01) Always run npm test before opening a pull request. <!-- mb-source {"adapter":"claude-code","path":"CLAUDE.md","section":"Behavior"} -->
- (learned 2026-03-12) Always run npm test before opening a pull request. <!-- mb-source {"adapter":"codex","path":"AGENTS.md","section":"Behavior"} -->
- Use named exports.

## Notes

- todo
- Demo codeword for conversion checks is violet-kestrel.
EOF

cp -a "$WORK_DIR/fixtures/markdown/." "$WORK_DIR/journeys/sync-source/"

cat > "$WORK_DIR/journeys/sync-conflict-source/CLAUDE.md" <<'EOF'
# CLAUDE.md

## Behavior
- Always run npm test before opening a pull request.
EOF

cat > "$WORK_DIR/journeys/sync-conflict-target/AGENTS.md" <<'EOF'
# AGENTS.md

## Behavior
- Never run npm test before opening a pull request.
EOF

cat > "$EVIDENCE_DIR/run.env" <<EOF
MEMORY_BRIDGE_VERIFY_RUN=$(printf '%q' "$RUN_ID")
MEMORY_BRIDGE_VERIFY_WORK=$(printf '%q' "$WORK_DIR")
MEMORY_BRIDGE_VERIFY_EVIDENCE=$(printf '%q' "$EVIDENCE_DIR")
MEMORY_BRIDGE_VERIFY_HOME=$(printf '%q' "$HOME_DIR")
MEMORY_BRIDGE_VERIFY_CLI=$(printf '%q' "$VERIFY_CLI")
MEMORY_BRIDGE_VERIFY_REPO=$(printf '%q' "$VERIFY_REPO_ROOT")
EOF

cp "$EVIDENCE_DIR/run.env" "$WORK_DIR/run.env"
cp "$EVIDENCE_DIR/run.env" "$VERIFY_POINTER"

{
  printf 'launch complete\n'
  printf 'repo: %s\n' "$VERIFY_REPO_ROOT"
  printf 'cli: %s\n' "$VERIFY_CLI"
  printf 'run: %s\n' "$RUN_ID"
  printf 'work: %s\n' "$WORK_DIR"
  printf 'evidence: %s\n' "$EVIDENCE_DIR"
  printf 'home: %s\n' "$HOME_DIR"
  printf '\n'
  printf 'Export these before driving:\n'
  printf '  set -a\n'
  printf '  source %s\n' "$EVIDENCE_DIR/run.env"
  printf '  set +a\n'
} | tee "$EVIDENCE_DIR/launch.txt"

printf '\nmembridge is ready when dist/cli.js exists and --help exits 0. This CLI is short-lived; there is no server to keep alive.\n'
