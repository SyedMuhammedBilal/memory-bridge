# Sync memory

Sync copies durable memories from a source tree into a target tree, optionally converting adapters. Default strategy is `merge`. `--dry-run` previews. Existing target files are protected unless `--force` is passed. `--fail-on-conflict` prints conflicting rule pairs, exits 1, and writes nothing even when `--force` is also set.

## Sub-features

- `sync-dry-run` reports added entries and writes nothing.
- `sync-create` writes a new target when the target path is empty and `--to` is set.
- `sync-refuse` exits 1 rather than overwrite existing target files.
- `sync-force` writes the merged result.
- `sync-fail-on-conflict` prints both sides of a conflict and leaves the target unchanged.
- `sync-strategies` accepts `merge`, `prefer-source`, and `prefer-target`.

## How to get to it (user POV)

- Run `membridge sync --source <path> --target <path> --from <adapter> --to <adapter> --dry-run`.
- Re-run with `--force` only after reviewing the preview.
- Run `membridge sync ... --fail-on-conflict --json` when source and target rules may disagree.

## Driving it with CLI

Preconditions:

- Launch and doctor have passed.
- `$MEMORY_BRIDGE_VERIFY_WORK/journeys/sync-source` is a copy of the Markdown sample.
- `$MEMORY_BRIDGE_VERIFY_WORK/journeys/sync-target` does not exist yet. An empty directory is treated as an initialized target and makes `sync --to grok-bot` fail.
- Conflict fixtures: source `CLAUDE.md` says `Always run npm test...`; target `AGENTS.md` says `Never run npm test...`.

- **Preview a grok-bot sync.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh sync-dry -- sync --source "$MEMORY_BRIDGE_VERIFY_WORK/journeys/sync-source" --target "$MEMORY_BRIDGE_VERIFY_WORK/journeys/sync-target" --from markdown --to grok-bot --dry-run`. Exit code `0`. Stdout contains `Dry run: no files written.` The target path is still missing.
- **Write a new target.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh sync-write -- sync --source "$MEMORY_BRIDGE_VERIFY_WORK/journeys/sync-source" --target "$MEMORY_BRIDGE_VERIFY_WORK/journeys/sync-target" --from markdown --to grok-bot`. Exit code `0`. `$MEMORY_BRIDGE_VERIFY_WORK/journeys/sync-target/memory.md` exists and contains `Priya Shah` and `violet-kestrel`.
- **Refuse a second write without --force.** Run the same sync again without `--force` via `drive.sh sync-refuse -- ... || true`. Exit code `1`. Stderr matches `Refusing to overwrite`.
- **Stop on conflict.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh sync-conflict -- sync --source "$MEMORY_BRIDGE_VERIFY_WORK/journeys/sync-conflict-source" --target "$MEMORY_BRIDGE_VERIFY_WORK/journeys/sync-conflict-target" --from claude-code --to codex --fail-on-conflict --force || true`. Exit code `1`. Stdout names `CLAUDE.md` and `AGENTS.md` and both rule sentences. Re-read the target `AGENTS.md` and confirm it still says `Never run npm test`.
- **Proof.** Save the written `memory.md` and the unchanged conflict target into the evidence directory, plus the dry-run transcript that showed the target path was still missing.

## Gotchas

- `--force` does not override `--fail-on-conflict`. A write during that journey is a bug.
- Dry-run success is not proof of a write. Confirm the target path is still missing after `--dry-run`.
- Do not pre-create `sync-target`. `sync` loads any existing directory as the target adapter, so an empty folder fails with `No Grok Bot / BOS memory files found.`
- Syncing Markdown onto Markdown may rewrite `MEMORY.md` into an index plus `memory/*.md` topic files. Assert the facts, not the original filename layout.
- `--to` is required to create a missing target in another adapter's layout.
- Never point `--target` at the repo checkout or the real home directory.
