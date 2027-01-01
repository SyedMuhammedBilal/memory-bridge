# Convert adapters

Convert reads one adapter, builds the canonical document, and renders another adapter. Users preview with `--dry-run` or by omitting `--output`. Writing needs `--output`. Existing files are left alone unless `--force` is passed. Dates, categories, and `mb-source` provenance should survive the hop.

## Sub-features

- `convert-dry-run` prints rendered files and writes nothing, even if `--output` is set.
- `convert-write` creates the target adapter files in an empty output directory.
- `convert-refuse` exits 1 when the output file already exists and `--force` is absent.
- `convert-force` replaces an existing output file.
- `convert-json` emits `schemaVersion` `1.0` plus rendered `files`.
- `convert-preview-no-output` prints a preview and a stderr hint when `--output` is omitted.

## How to get to it (user POV)

- Run `membridge convert --from grok-bot --to cursor --input <path> --dry-run`.
- Re-run with `--output <new-dir>` after the preview looks right.
- Pass `--json` for the canonical document and rendered files.
- Convert to `json` when a portable snapshot is needed.

## Driving it with CLI

Preconditions:

- Launch and doctor have passed.
- `$MEMORY_BRIDGE_VERIFY_WORK/fixtures/grok-bot` is the copied Grok Bot sample, including `violet-kestrel` and `(learned 2026-03-12)`.
- `$MEMORY_BRIDGE_VERIFY_WORK/journeys/convert-out` exists and is empty.

- **Preview without writing.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh convert-dry -- convert --from grok-bot --to cursor --input "$MEMORY_BRIDGE_VERIFY_WORK/fixtures/grok-bot" --output "$MEMORY_BRIDGE_VERIFY_WORK/journeys/convert-out" --dry-run`. Exit code `0`. Stdout shows Cursor rule files and `learned 2026-03-12`. `$MEMORY_BRIDGE_VERIFY_WORK/journeys/convert-out` is still empty.
- **Write Cursor rules.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh convert-write -- convert --from grok-bot --to cursor --input "$MEMORY_BRIDGE_VERIFY_WORK/fixtures/grok-bot" --output "$MEMORY_BRIDGE_VERIFY_WORK/journeys/convert-out"`. Exit code `0`. Stdout starts with `Wrote`. The output tree contains `.cursor/rules/*.mdc` files whose contents mention `Priya Shah` or `violet-kestrel`.
- **Round-trip through JSON.** Run `.cursor/skills/verify-memory-bridge/scripts/drive.sh convert-json -- convert --from markdown --to json --input "$MEMORY_BRIDGE_VERIFY_WORK/fixtures/markdown" --json --dry-run`. Exit code `0`. JSON `document.schemaVersion` is `1.0` and `document.entries` is non-empty.
- **Refuse overwrite.** Write a sentinel file at `$MEMORY_BRIDGE_VERIFY_WORK/journeys/convert-refuse/AGENTS.md`, then run `convert --from grok-bot --to codex --input "$MEMORY_BRIDGE_VERIFY_WORK/fixtures/grok-bot" --output "$MEMORY_BRIDGE_VERIFY_WORK/journeys/convert-refuse/AGENTS.md" || true`. Exit code `1`. Stderr matches `Refusing to overwrite`. The sentinel bytes are unchanged.
- **Proof.** Copy the written `.cursor/rules` tree listing and one `.mdc` file into the evidence directory. Keep the dry-run transcript that showed the output directory was still empty.

## Gotchas

- Omitting `--output` never writes files; it only previews. That is not proof that `--output` works.
- `--dry-run` with `--output` must still write nothing. Check the directory after the command.
- `--from` can be omitted when detection has a single winner. The Grok Bot sample is unambiguous; mixed trees are not.
- A convert into the repo `examples/` directory would mutate the checkout. Always write under the work directory.
- Cursor output is a directory of `.mdc` files, not a single `MEMORY.md`.
