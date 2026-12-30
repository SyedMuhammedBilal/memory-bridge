#!/usr/bin/env bash
# Composite GitHub Action entrypoint for `membridge lint`.
# Inputs arrive as environment variables so workflow values cannot break out of the shell.
set -euo pipefail

action_path="${ACTION_PATH:-}"
if [ -z "${action_path}" ]; then
  echo "ACTION_PATH is required." >&2
  exit 1
fi
# GitHub Windows runners expose action_path with backslashes.
action_path="${action_path//\\//}"

input_path="${INPUT_PATH:-.}"
if [ -z "${input_path}" ]; then
  input_path="."
fi
input_strict="${INPUT_STRICT:-true}"
input_stale_days="${INPUT_STALE_DAYS:-}"
input_from="${INPUT_FROM:-}"

cli="${action_path}/dist/cli.js"
if [ ! -f "${cli}" ]; then
  echo "membridge CLI not found at ${cli}." >&2
  exit 1
fi

strict_normalized="$(printf '%s' "${input_strict}" | tr '[:upper:]' '[:lower:]')"
if [ "${strict_normalized}" != "true" ] && [ "${strict_normalized}" != "false" ]; then
  echo "strict must be true or false." >&2
  exit 1
fi

json_args=(lint "${input_path}" --format json)
github_args=(lint "${input_path}" --format github)

if [ "${strict_normalized}" = "true" ]; then
  github_args+=(--strict)
fi

if [ -n "${input_stale_days}" ]; then
  json_args+=(--stale-days "${input_stale_days}")
  github_args+=(--stale-days "${input_stale_days}")
fi

if [ -n "${input_from}" ]; then
  json_args+=(--from "${input_from}")
  github_args+=(--from "${input_from}")
fi

json_file="$(mktemp)"
cleanup() {
  rm -f "${json_file}"
}
trap cleanup EXIT

# JSON mode never receives --strict, so a non-zero exit is a real CLI failure.
# Counts are captured here so --strict on the annotation run cannot skip outputs.
set +e
node "${cli}" "${json_args[@]}" >"${json_file}"
json_code=$?
set -e
if [ "${json_code}" -ne 0 ]; then
  exit "${json_code}"
fi

JSON_FILE="${json_file}" node --input-type=module -e '
import { appendFileSync, readFileSync } from "node:fs";

const result = JSON.parse(readFileSync(process.env.JSON_FILE, "utf8"));
const warnings = Number(result.counts?.warn ?? 0);
const info = Number(result.counts?.info ?? 0);
const findings = Array.isArray(result.findings)
  ? result.findings.length
  : warnings + info;
const summary = JSON.stringify({ warnings, info, findings });
const outputPath = process.env.GITHUB_OUTPUT;
if (outputPath) {
  appendFileSync(
    outputPath,
    `warnings=${warnings}\ninfo=${info}\nfindings=${findings}\nsummary=${summary}\n`,
  );
}
'

set +e
node "${cli}" "${github_args[@]}"
lint_code=$?
set -e
exit "${lint_code}"
