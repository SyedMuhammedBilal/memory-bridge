# memory-bridge

AI agents keep durable memory in incompatible files: Claude Code writes `CLAUDE.md` and `MEMORY.md`, Cursor writes `.cursor/rules/*.mdc`, Codex writes `AGENTS.md`, and Grok Bot / BOS keep dated `user_profile` / `behavior` / `world` / `workstream` facts. Switching tools usually means copy-paste, lost dates, and flattened rules.

**memory-bridge** converts those memories through a canonical intermediate format (`schemaVersion: "1.0"`) so categories, learned dates, entities, and provenance survive the trip. It ships as a TypeScript CLI and a drop-in `SKILL.md` for Cursor, Claude Code, Codex, Grok Bot, and BOS.

This repository is the v1 source tree. **It is not published to npm yet.** Run it from a local checkout.

## Quick start

```bash
git clone https://github.com/SyedMuhammedBilal/memory-bridge.git
cd memory-bridge
npm install
npm run build

node dist/cli.js list-adapters
node dist/cli.js detect examples/claude-code
node dist/cli.js inspect examples/grok-bot
node dist/cli.js convert --from claude-code --to grok-bot --input examples/claude-code --dry-run
```

Write converted files to a new directory:

```bash
node dist/cli.js convert \
  --from claude-code \
  --to cursor \
  --input examples/claude-code \
  --output /tmp/harborlight-cursor
```

The CLI refuses to overwrite existing files unless you pass `--force`. Use `--dry-run` to preview, and `--json` when you want machine-readable output.

## Before / after

Source: `examples/grok-bot/memory.md`

```markdown
## user_profile
- (learned 2026-03-12) The maintainer is a staff engineer who prefers concise PR summaries.

## world
### Person: Priya Shah
- (learned 2026-06-01) Priya Shah owns the billing ledger and reviews invoice PRs.
```

Convert to Codex:

```bash
node dist/cli.js convert --from grok-bot --to codex --input examples/grok-bot --dry-run
```

Preview (`AGENTS.md`):

```markdown
## Profile
- (learned 2026-03-12) The maintainer is a staff engineer who prefers concise PR summaries.

## World
### Person: Priya Shah
- (learned 2026-06-01) Priya Shah owns the billing ledger and reviews invoice PRs.
```

The same facts can round-trip to Cursor rules, Claude Code memory, portable Markdown, or canonical JSON.

## CLI

| Command | What it does |
| --- | --- |
| `detect <path>` | Report which agent memory formats exist in a file or directory |
| `inspect <path> [--from <adapter>] [--json]` | Parse and summarize counts by category, dated entries, and duplicates |
| `convert --from <adapter> --to <adapter> --input <path> [--output <path>] [--dry-run] [--force] [--json]` | Convert between any two adapters, including canonical `json` |
| `list-adapters` | List adapters and the file patterns they recognize |

`--from` can be omitted on `inspect` and `convert` when detection has a single clear winner.

## Supported adapters

| Adapter | Formats |
| --- | --- |
| `claude-code` | `CLAUDE.md`, `CLAUDE.local.md`, `.claude/CLAUDE.md`, `.claude/rules/*.md`, `MEMORY.md`, topic files under `memory/` |
| `cursor` | `.cursor/rules/*.mdc` with YAML frontmatter (`description`, `globs`, `alwaysApply`) and legacy `.cursorrules` |
| `codex` | `AGENTS.md` / `AGENTS.override.md` with sectioned instructions and durable notes |
| `grok-bot` | Grok Bot / BOS durable memory: `user_profile`, `behavior`, `world`, `workstream`, `(learned YYYY-MM-DD)` dates, entity headers |
| `markdown` | Portable `MEMORY.md` and `memory/` or `memories/` folders |
| `json` | Canonical memory-bridge IR (`schemaVersion: "1.0"`) |

Canonical entries keep:

- `id`, `category` (`profile`, `behavior`, `world`, `workstream`, `note`), `content`
- optional `learnedAt` (`YYYY-MM-DD`)
- optional `source` (`adapter`, `path`, `section`)
- optional `tags` and `entity` (`kind`, `name`)

Deduplication is deterministic: same category + entity + normalized content collapse to one entry, keeping the earliest date.

## Use the agent skill

Copy or clone this repository into a skills directory your agent already loads, for example:

- Cursor: `.cursor/skills/memory-bridge/` or a project skill folder
- Claude Code: `.claude/skills/memory-bridge/`
- Codex: a skills directory that contains `SKILL.md`
- Grok Bot / BOS: drop the repo where the bot can read `SKILL.md`

`SKILL.md` tells the agent to build the local CLI, detect formats, dry-run conversions, and avoid overwriting files. After the agent builds the project, ask:

> Convert the Claude Code memory in this repo to Grok Bot format. Dry-run first.

## Contributing

Adapters are one file each under `src/adapters/`. See [CONTRIBUTING.md](CONTRIBUTING.md) for the step-by-step guide and a minimal template. Sample inputs live in [`examples/`](examples/).

## Development

```bash
npm install
npm run typecheck
npm run build
npm test
```

Requires Node.js 20+. Runtime dependencies: none.

## License

MIT © 2026 Syed Belal
