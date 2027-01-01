#!/usr/bin/env bash
# Read-only health check: built binary exists, matches package.json, and runs.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "$SCRIPT_DIR/common.sh"

verify_load_run

fail=0
report() {
  printf '%s\n' "$*"
}

# Check the work directory before creating any isolated HOME/TMPDIR paths.
# verify_isolated_env runs mkdir -p and would otherwise recreate a cleaned-up work dir.
if [[ ! -d "$MEMORY_BRIDGE_VERIFY_WORK" ]]; then
  report "FAIL isolated work directory missing: $MEMORY_BRIDGE_VERIFY_WORK"
  mkdir -p "$MEMORY_BRIDGE_VERIFY_EVIDENCE"
  {
    printf 'doctor FAIL\n'
    printf 'version=\n'
    printf 'cli=%s\n' "$MEMORY_BRIDGE_VERIFY_CLI"
  } > "$MEMORY_BRIDGE_VERIFY_EVIDENCE/doctor.txt"
  report "doctor failed; do not drive this build"
  exit 1
fi

verify_isolated_env

if [[ ! -f "$MEMORY_BRIDGE_VERIFY_CLI" ]]; then
  report "FAIL binary missing: $MEMORY_BRIDGE_VERIFY_CLI"
  fail=1
else
  report "OK binary exists: $MEMORY_BRIDGE_VERIFY_CLI"
fi

if [[ -f "$MEMORY_BRIDGE_VERIFY_CLI" && ! -x "$MEMORY_BRIDGE_VERIFY_CLI" ]]; then
  report "FAIL binary is not executable: $MEMORY_BRIDGE_VERIFY_CLI"
  fail=1
elif [[ -x "$MEMORY_BRIDGE_VERIFY_CLI" ]]; then
  report "OK binary is executable"
fi

expected_version="$(node -p "JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).version" "$MEMORY_BRIDGE_VERIFY_REPO/package.json")"
actual_version=""
if actual_version="$(cd "$MEMORY_BRIDGE_VERIFY_WORK" && node "$MEMORY_BRIDGE_VERIFY_CLI" --version)"; then
  actual_version="${actual_version//$'\n'/}"
  if [[ "$actual_version" == "$expected_version" ]]; then
    report "OK version matches package.json: $actual_version"
  else
    report "FAIL version mismatch: cli=$actual_version package.json=$expected_version"
    fail=1
  fi
else
  report "FAIL --version did not run cleanly"
  fail=1
fi

help_out=""
if help_out="$(cd "$MEMORY_BRIDGE_VERIFY_WORK" && node "$MEMORY_BRIDGE_VERIFY_CLI" --help)"; then
  if printf '%s\n' "$help_out" | grep -q 'membridge lint <path>' \
    && printf '%s\n' "$help_out" | grep -q 'membridge sync --source' \
    && printf '%s\n' "$help_out" | grep -q 'membridge convert --from'; then
    report "OK --help lists lint, sync, and convert"
  else
    report "FAIL --help output is missing expected commands"
    fail=1
  fi
else
  report "FAIL --help did not run cleanly"
  fail=1
fi

adapters_out=""
if adapters_out="$(cd "$MEMORY_BRIDGE_VERIFY_WORK" && node "$MEMORY_BRIDGE_VERIFY_CLI" list-adapters --json)"; then
  if printf '%s\n' "$adapters_out" | grep -q '"name": "claude-code"' \
    && printf '%s\n' "$adapters_out" | grep -q '"name": "grok-bot"'; then
    report "OK list-adapters --json includes claude-code and grok-bot"
  else
    report "FAIL list-adapters --json is missing expected adapters"
    fail=1
  fi
else
  report "FAIL list-adapters --json did not run cleanly"
  fail=1
fi

report "OK isolated work directory: $MEMORY_BRIDGE_VERIFY_WORK"

if [[ "$HOME" != "$MEMORY_BRIDGE_VERIFY_HOME" ]]; then
  report "FAIL HOME is not isolated"
  fail=1
else
  report "OK HOME isolated at $HOME"
fi

mkdir -p "$MEMORY_BRIDGE_VERIFY_EVIDENCE"
{
  printf 'doctor %s\n' "$([[ "$fail" -eq 0 ]] && echo PASS || echo FAIL)"
  printf 'version=%s\n' "$actual_version"
  printf 'cli=%s\n' "$MEMORY_BRIDGE_VERIFY_CLI"
} > "$MEMORY_BRIDGE_VERIFY_EVIDENCE/doctor.txt"

if [[ "$fail" -ne 0 ]]; then
  report "doctor failed; do not drive this build"
  exit 1
fi

report "doctor passed"
exit 0
