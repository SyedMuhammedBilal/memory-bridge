#!/usr/bin/env bash
# Run the compiled membridge CLI in the isolated workspace and save a transcript.
# Usage: drive.sh <artifact-stem> -- <membridge args...>
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "$SCRIPT_DIR/common.sh"

verify_load_run
verify_isolated_env

if [[ $# -lt 3 || "$2" != "--" ]]; then
  verify_die "usage: drive.sh <artifact-stem> -- <membridge args...>"
fi

stem="$1"
shift 2

if [[ ! "$stem" =~ ^[A-Za-z0-9._-]+$ ]]; then
  verify_die "artifact stem must be a simple filename token"
fi

out_dir="$MEMORY_BRIDGE_VERIFY_EVIDENCE"
mkdir -p "$out_dir"
stdout_file="$out_dir/${stem}.stdout"
stderr_file="$out_dir/${stem}.stderr"
meta_file="$out_dir/${stem}.meta.txt"
transcript_file="$out_dir/${stem}.transcript.txt"

cmd=(node "$MEMORY_BRIDGE_VERIFY_CLI" "$@")

set +e
(
  cd "$MEMORY_BRIDGE_VERIFY_WORK"
  "${cmd[@]}"
) >"$stdout_file" 2>"$stderr_file"
code=$?
set -e

{
  printf 'cwd=%s\n' "$MEMORY_BRIDGE_VERIFY_WORK"
  printf 'home=%s\n' "$HOME"
  printf 'command='
  printf '%q ' "${cmd[@]}"
  printf '\n'
  printf 'exit=%s\n' "$code"
} >"$meta_file"

{
  printf '$'
  printf ' %q' "${cmd[@]}"
  printf '\n'
  printf -- '--- stdout ---\n'
  cat "$stdout_file"
  printf -- '--- stderr ---\n'
  cat "$stderr_file"
  printf -- '--- exit %s ---\n' "$code"
} >"$transcript_file"

cat "$transcript_file"
exit "$code"
