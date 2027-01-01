# Detect, inspect, and diff

These read-only commands tell a user which memory formats exist, summarize parsed entries, list adapters, and compare two trees. They are the discovery path. The CLI has no `init` or `status` command.

## Sub-features

- `detect-formats` reports adapter names, confidence, and files for a path.
- `detect-json` emits `{ path, matches }` JSON.
- `inspect-summary` prints adapter, file list, entry counts, dated counts, and category totals.
- `inspect-json` emits the same summary as JSON.
- `list-adapters` prints every registered adapter and its file patterns.
- `diff-trees` reports only-left, only-right, shared, and changed entries.

## How to get to it (user POV)

- Run `membridge detect <path>` in a repo with agent memory files.
- Run `membridge inspect <path> --from <adapter>`.
- Run `membridge list-adapters`.
- Run `membridge diff --left <path> --right <path> --left-from <adapter> --right-from <adapter>`.

## Driving it with CLI

Preconditions:

- Launch and doctor have passed.
- Copied samples exist under `$MEMORY_BRIDGE_VERIFY_WORK/fixtures/`.

- **Detect Claude Code.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh detect-claude -- detect "$MEMORY_BRIDGE_VERIFY_WORK/fixtures/claude-code" --json`. Exit code `0`. JSON `matches[0].adapter` is `claude-code`. `grok-bot` is absent.
- **Detect Cursor.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh detect-cursor -- detect "$MEMORY_BRIDGE_VERIFY_WORK/fixtures/cursor" --json`. Exit code `0`. Some match has adapter `cursor`.
- **Inspect Grok Bot.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh inspect-grok -- inspect "$MEMORY_BRIDGE_VERIFY_WORK/fixtures/grok-bot" --from grok-bot`. Exit code `0`. Stdout includes `Adapter: grok-bot`, `Files: memory.md`, and `Entries: 9`.
- **Inspect Codex as JSON.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh inspect-codex -- inspect "$MEMORY_BRIDGE_VERIFY_WORK/fixtures/codex" --from codex --json`. Exit code `0`. JSON `total` is at least 5 and `dated` is at least 3.
- **List adapters.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh list-adapters -- list-adapters`. Exit code `0`. Stdout includes `claude-code`, `cursor`, `codex`, `grok-bot`, and `antigravity`.
- **Diff Grok Bot against Markdown.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh diff-grok-md -- diff --left "$MEMORY_BRIDGE_VERIFY_WORK/fixtures/grok-bot" --right "$MEMORY_BRIDGE_VERIFY_WORK/fixtures/markdown" --left-from grok-bot --right-from markdown --json`. Exit code `0`. JSON `left.adapter` is `grok-bot`, `right.adapter` is `markdown`, `shared` has at least 3 entries, and some `onlyLeft` content includes `America/Los_Angeles`.
- **Missing path fails.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh detect-missing -- detect "$MEMORY_BRIDGE_VERIFY_WORK/does-not-exist" || true`. Exit code `1`. Stderr matches `Path not found`.
- **Proof.** Keep the JSON transcripts. These commands must not create files in the fixture trees.

## Gotchas

- `detect` can report more than one adapter. Claude Code samples also match `markdown` because they contain `MEMORY.md`.
- `inspect` without `--from` fails or guesses when detection is ambiguous. Pass `--from` for mixed trees.
- `diff` needs `--left-from` / `--right-from` when a path is ambiguous.
- Bare `membridge` with no command prints help and exits 1. That is not a detect failure.
- There is no `membridge status` or `membridge init`. Do not invent those commands.
