#!/usr/bin/env bash
# Shared paths and isolation for verify-memory-bridge helpers.
# Source this file; do not execute it.

set -euo pipefail

VERIFY_SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERIFY_REPO_ROOT="$(cd "$VERIFY_SKILL_DIR/../../.." && pwd)"
VERIFY_CLI="$VERIFY_REPO_ROOT/dist/cli.js"
VERIFY_POINTER="/tmp/memory-bridge-verify-current.env"

verify_die() {
  printf 'verify-memory-bridge: %s\n' "$*" >&2
  exit 1
}

verify_load_run() {
  if [[ -n "${MEMORY_BRIDGE_VERIFY_EVIDENCE:-}" && -f "${MEMORY_BRIDGE_VERIFY_EVIDENCE}/run.env" ]]; then
    # shellcheck disable=SC1091
    source "${MEMORY_BRIDGE_VERIFY_EVIDENCE}/run.env"
  elif [[ -f "$VERIFY_POINTER" ]]; then
    # shellcheck disable=SC1090
    source "$VERIFY_POINTER"
  else
    verify_die "no active run. Execute scripts/launch.sh first."
  fi

  : "${MEMORY_BRIDGE_VERIFY_RUN:?}"
  : "${MEMORY_BRIDGE_VERIFY_WORK:?}"
  : "${MEMORY_BRIDGE_VERIFY_EVIDENCE:?}"
  : "${MEMORY_BRIDGE_VERIFY_HOME:?}"
  : "${MEMORY_BRIDGE_VERIFY_CLI:?}"
  : "${MEMORY_BRIDGE_VERIFY_REPO:?}"
}

verify_isolated_env() {
  export HOME="$MEMORY_BRIDGE_VERIFY_HOME"
  export XDG_CONFIG_HOME="$MEMORY_BRIDGE_VERIFY_HOME/.config"
  export XDG_DATA_HOME="$MEMORY_BRIDGE_VERIFY_HOME/.local/share"
  export XDG_CACHE_HOME="$MEMORY_BRIDGE_VERIFY_HOME/.cache"
  export TMPDIR="$MEMORY_BRIDGE_VERIFY_WORK/tmp"
  mkdir -p "$HOME" "$XDG_CONFIG_HOME" "$XDG_DATA_HOME" "$XDG_CACHE_HOME" "$TMPDIR"
}
