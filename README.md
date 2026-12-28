# memory-bridge

**Move durable agent memory and rules between Claude Code, Cursor, Codex, Grok Bot / BOS, and Markdown — without losing dates, categories, or provenance.**

[![CI](https://github.com/SyedMuhammedBilal/memory-bridge/actions/workflows/ci.yml/badge.svg)](https://github.com/SyedMuhammedBilal/memory-bridge/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Runtime dependencies](https://img.shields.io/badge/runtime%20dependencies-0-blue.svg)](package.json)

`memory-bridge` is an open-source **agent skill** (`SKILL.md`) and a lightweight TypeScript CLI. Drop the repo into your agent, or run the CLI from a local checkout, and convert memory files through a canonical intermediate format (`schemaVersion: "1.0"`).

## Use as an Agent Skill (`SKILL.md`)

Clone this repository into the skills folder your agent already loads. Keep the whole checkout together: `SKILL.md` sits at the repo root and tells the agent to build and run the local CLI.

```bash
# Cursor (project)
git clone https://github.com/SyedMuhammedBilal/memory-bridge.git .cursor/skills/memory-bridge

# Claude Code (project)
git clone https://github.com/SyedMuhammedBilal/memory-bridge.git .claude/skills/memory-bridge

# Codex (project)
git clone https://github.com/SyedMuhammedBilal/memory-bridge.git .agents/skills/memory-bridge

# Grok Bot / BOS (on the bot computer)
git clone https://github.com/SyedMuhammedBilal/memory-bridge.git ~/agent-data/workflows/memory-bridge
```

Personal installs use the matching home directories: `~/.cursor/skills/memory-bridge`, `~/.claude/skills/memory-bridge`, and `~/.agents/skills/memory-bridge`.

Then ask the agent:

> Detect which memory formats exist in this repo and inspect them.

> Convert the Claude Code memory in `examples/claude-code` to Grok Bot format. Dry-run first.

> Sync `AGENTS.md` into Cursor rules. Preview the files, and do not overwrite anything unless I say so.

`SKILL.md` instructs the agent to detect formats, dry-run conversions, preserve `(learned YYYY-MM-DD)` dates, and refuse to overwrite files unless you pass `--force`.

## Why `memory-bridge`?

Every agent stores standing instructions and learned facts in a different shape:

- Claude Code uses `CLAUDE.md`, `.claude/rules/*.md`, and `MEMORY.md` topic files.
- Cursor uses `.cursor/rules/*.mdc` with YAML frontmatter, plus legacy `.cursorrules`.
- Codex uses sectioned `AGENTS.md`.
- Grok Bot / BOS use `user_profile`, `behavior`, `world`, and `workstream` facts with `(learned YYYY-MM-DD)` dates and entity headers.
- Portable notes often live in a plain `MEMORY.md`.

Switching tools usually means copy-paste, flattened rules, and lost dates. `memory-bridge` parses each format into one canonical document, then renders any target adapter.

```mermaid
flowchart LR
  CC[Claude Code] --> IR[Canonical IR v1.0]
  CU[Cursor] --> IR
  CX[Codex] --> IR
  GB[Grok Bot and BOS] --> IR
  MD[Markdown] --> IR
  IR --> T[Any target adapter]
```

Canonical entries keep `id`, `category` (`profile`, `behavior`, `world`, `workstream`, `note`), `content`, optional `learnedAt` (`YYYY-MM-DD`), optional `source` (`adapter`, `path`, `section`), optional `tags`, and optional `entity` (`kind`, `name`). Deduplication is deterministic: the same category, entity, and normalized content collapse to one entry, keeping the earliest date.

## Quick Start (CLI)

Run the CLI from a local checkout. `memory-bridge` is not on the npm registry yet, so these commands use the compiled `dist/cli.js` in this repository. Requires Node.js 20+.

```bash
git clone https://github.com/SyedMuhammedBilal/memory-bridge.git
cd memory-bridge
npm install
npm run build

node dist/cli.js list-adapters
node dist/cli.js detect examples/claude-code
node dist/cli.js inspect examples/grok-bot
node dist/cli.js convert --from grok-bot --to codex --input examples/grok-bot --dry-run
```

Write converted files to a new directory:

```bash
node dist/cli.js convert \
  --from claude-code \
  --to cursor \
  --input examples/claude-code \
  --output /tmp/harborlight-cursor
```

The CLI refuses to overwrite existing files unless you pass `--force`. Use `--dry-run` to preview, and `--json` for machine-readable output. `--from` can be omitted on `inspect` and `convert` when detection has a single clear winner.

## Before / After Demo

These commands and snippets were captured from this repository’s CLI against `examples/`.

Inspect the Grok Bot sample:

```bash
node dist/cli.js inspect examples/grok-bot
```

```text
Adapter: grok-bot
Path: examples/grok-bot
Files: memory.md
Entries: 9
Dated entries: 5
Duplicates removed: 0
By category:
  profile: 2
  behavior: 3
  world: 2
  workstream: 1
  note: 1
```

**Before** — excerpt from `examples/grok-bot/memory.md`:

```markdown
## user_profile

- (learned 2026-03-12) The maintainer is a staff engineer who prefers concise PR summaries.
- The team works in America/Los_Angeles.

## world

### Project: Harborlight

- (learned 2026-05-20) Harborlight invoices are generated nightly at 02:00 UTC.

### Person: Priya Shah

- (learned 2026-06-01) Priya Shah owns the billing ledger and reviews invoice PRs.
```

Convert to Codex:

```bash
node dist/cli.js convert --from grok-bot --to codex --input examples/grok-bot --dry-run
```

**After** — CLI preview of `AGENTS.md`:

```markdown
# AGENTS.md

Durable instructions and notes converted by memory-bridge.

## Profile

- (learned 2026-03-12) The maintainer is a staff engineer who prefers concise PR summaries.
- The team works in America/Los_Angeles.

## Behavior

- (learned 2026-04-02) Always run `npm test` before opening a pull request.
- Never commit secrets or `.env` files.
- Use named exports. Do not add default exports.

## World

### Project: Harborlight

- (learned 2026-05-20) Harborlight invoices are generated nightly at 02:00 UTC.

### Person: Priya Shah

- (learned 2026-06-01) Priya Shah owns the billing ledger and reviews invoice PRs.

## Workstream

- (learned 2026-12-20) Migrating Harborlight memories from Claude Code to other agents.

## Durable notes

- Demo codeword for conversion checks is `violet-kestrel`.
```

The same facts convert to Cursor rules, Claude Code memory, portable Markdown, or canonical JSON.

## Supported Adapters

| Adapter | Reads / writes |
| --- | --- |
| `claude-code` | `CLAUDE.md`, `CLAUDE.local.md`, `.claude/CLAUDE.md`, `.claude/rules/*.md`, `MEMORY.md`, topic files under `memory/` |
| `cursor` | `.cursor/rules/*.mdc` with YAML frontmatter (`description`, `globs`, `alwaysApply`) and legacy `.cursorrules` |
| `codex` | `AGENTS.md` / `AGENTS.override.md` with sectioned instructions and durable notes |
| `grok-bot` | Grok Bot / BOS durable memory: `user_profile`, `behavior`, `world`, `workstream`, `(learned YYYY-MM-DD)` dates, entity headers |
| `markdown` | Portable `MEMORY.md` and `memory/` or `memories/` folders |
| `json` | Canonical memory-bridge IR (`schemaVersion: "1.0"`) |

Sample trees for every adapter live in [`examples/`](examples/).

## CLI Reference

| Command | What it does |
| --- | --- |
| `detect <path>` | Report which agent memory formats exist in a file or directory |
| `inspect <path> [--from <adapter>] [--json]` | Parse and summarize counts by category, dated entries, and duplicates |
| `convert --from <adapter> --to <adapter> --input <path> [--output <path>] [--dry-run] [--force] [--json]` | Convert between any two adapters, including canonical `json` |
| `list-adapters` | List adapters and the file patterns they recognize |

`--help` and `--version` are also supported. The process sets `process.exitCode` so piped output is not truncated.

## Add Your Tool in 15 Minutes

Adapters are one file each under `src/adapters/`. Implement `MemoryAdapter`, register it in `src/registry.ts`, and add `tests/adapters/<name>.test.ts`.

```ts
export interface MemoryAdapter {
  name: string;
  displayName: string;
  description: string;
  filePatterns: string[];
  detect(context: AdapterContext): DetectMatch | undefined;
  parse(context: AdapterContext): MemoryDocument;
  render(document: MemoryDocument): RenderResult;
}
```

A complete starter template lives in [CONTRIBUTING.md](CONTRIBUTING.md). After you add the adapter:

```bash
npm test
node dist/cli.js list-adapters
```

## Good First PRs / Adapter Wishlist

Fork the repo and open a PR for any of these. Each one is a self-contained adapter:

- **Windsurf** rules / memories
- **Cline** `.clinerules` and memory files
- **Roo Code** rules
- **Mem0** exported memories
- **OpenClaw** durable notes
- **Notion** exported memory pages

Also welcome: better round-trip fidelity for existing adapters, extra fixtures under `examples/`, and docs that show a real migration.

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, adapter rules, and the PR checklist.

## Development

```bash
npm install
npm run typecheck
npm run build
npm test
```

CI runs install, typecheck, build, and tests on Node.js 20 and 22.

## License

MIT © 2026 Syed Belal
