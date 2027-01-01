#!/usr/bin/env bash
# Remove the isolated work directory. Proof artifacts stay in the evidence dir.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "$SCRIPT_DIR/common.sh"

verify_load_run

work="$MEMORY_BRIDGE_VERIFY_WORK"
evidence="$MEMORY_BRIDGE_VERIFY_EVIDENCE"

case "$work" in
  /tmp/memory-bridge-verify-*) ;;
  *)
    verify_die "refusing to delete unexpected work directory: $work"
    ;;
esac

if [[ "$work" == "$evidence" ]]; then
  verify_die "work and evidence directories must be distinct"
fi

if [[ -d "$work" ]]; then
  rm -rf "$work"
fi

if [[ -f "$VERIFY_POINTER" ]]; then
  # Drop the pointer only when it still names this run.
  if grep -q "MEMORY_BRIDGE_VERIFY_RUN=$(printf '%q' "$MEMORY_BRIDGE_VERIFY_RUN")" "$VERIFY_POINTER"; then
    rm -f "$VERIFY_POINTER"
  fi
fi

if [[ -d "$work" ]]; then
  verify_die "work directory still exists after cleanup: $work"
fi

if [[ ! -d "$evidence" ]]; then
  verify_die "evidence directory disappeared: $evidence"
fi

{
  printf 'cleanup complete\n'
  printf 'removed_work=%s\n' "$work"
  printf 'kept_evidence=%s\n' "$evidence"
} | tee "$evidence/cleanup.txt"

printf 'proof artifacts remain in %s\n' "$evidence"
