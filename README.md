<p align="center">
  <img src="https://raw.githubusercontent.com/SyedMuhammedBilal/memory-bridge/main/assets/logo.png" alt="membridge logo" width="128" height="128" />
</p>

<p align="center">
  <img src="assets/banner.svg" alt="memory-bridge connects Claude Code, Cursor, Codex, Grok Bot, and Markdown memory" width="920" />
</p>

<p align="center">
  <a href="https://github.com/SyedMuhammedBilal/memory-bridge/actions/workflows/ci.yml"><img src="https://github.com/SyedMuhammedBilal/memory-bridge/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://www.npmjs.com/package/@syedbielal/membridge"><img src="https://img.shields.io/npm/v/@syedbielal/membridge.svg" alt="npm version" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="License: MIT" /></a>
</p>

<p align="center">
  <strong>Move durable agent memory and rules between Claude Code, Cursor, Codex, GitHub Copilot, Windsurf, Cline / Roo Code, Antigravity, OpenClaw, Mem0, Grok Bot / BOS, and Markdown — without losing dates, categories, or provenance.</strong>
</p>

<p align="center">
  <a href="#demo">Demo</a> ·
  <a href="#drop-in-agent-skill-skillmd">Agent Skill</a> ·
  <a href="#cli-quick-start">Quick Start</a> ·
  <a href="#cli-reference">CLI</a> ·
  <a href="#supported-adapters">Adapters</a> ·
  <a href="#good-first-prs">Good First PRs</a>
</p>

`membridge` (package [`@syedbielal/membridge`](https://www.npmjs.com/package/@syedbielal/membridge), repo `memory-bridge`) is an open-source **agent skill** (`SKILL.md`) and a lightweight TypeScript CLI. Install the skill, or run the CLI with `npx @syedbielal/membridge`, and convert, compare, sync, and lint memory files through a canonical intermediate format (`schemaVersion: "1.0"`). Requires Node.js 20+.

## Demo

![Terminal showing membridge lint detecting two missing file paths and two missing npm scripts in a sample CLAUDE.md](docs/assets/cli-lint-demo.png)

![Terminal showing membridge converting CLAUDE.md to a Cursor rule, syncing it to Codex AGENTS.md, and detecting all three formats](docs/assets/cli-sync-demo.png)

Captured with membridge 0.5.1 in a sample project. The lint example shows stale references; the second example transfers the corrected instructions to Cursor and Codex.

## Drop-In Agent Skill (`SKILL.md`)

Install as an Agent Skill (Claude Code, Cursor, Codex, etc.):

```bash
npx skills add SyedMuhammedBilal/memory-bridge
```

`SKILL.md` sits at the repo root and tells the agent how to run the CLI.

Then lint a repository and ask the agent:

```bash
npx @syedbielal/membridge lint .
```

> Detect which memory formats exist in this repo and inspect them.

> Lint the Grok Bot memory in `examples/grok-bot` and flag undated or stale facts.

> Diff `examples/grok-bot` against `examples/markdown` and tell me what would be lost.

> Convert the Claude Code memory in `examples/claude-code` to Grok Bot format. Dry-run first.

> Sync `AGENTS.md` into Cursor rules. Preview the files, and do not overwrite anything unless I say so.

`SKILL.md` instructs the agent to detect formats, lint and diff before migrating, dry-run conversions and syncs, preserve `(learned YYYY-MM-DD)` dates, and refuse to overwrite files unless you pass `--force`.

## Why `memory-bridge`?

Every agent stores standing instructions and learned facts in a different shape:

- Claude Code uses `CLAUDE.md`, `.claude/rules/*.md`, and `MEMORY.md` topic files.
- Cursor uses `.cursor/rules/*.mdc` with YAML frontmatter, plus legacy `.cursorrules`.
- Codex uses sectioned `AGENTS.md`.
- GitHub Copilot uses `.github/copilot-instructions.md` and path-scoped `.github/instructions/*.instructions.md`.
- Windsurf uses `.windsurfrules` and `.windsurf/rules/*.md` with `trigger`, `description`, and `globs` frontmatter.
- Cline / Roo Code use `.clinerules` (file or directory) and `.roo/rules/*.md`.
- Antigravity uses `.agents/rules/*.md` with YAML `trigger` frontmatter, standalone `GEMINI.md` / `.agents/GEMINI.md` / `.agents/AGENTS.md`, and legacy `.agent/rules/*.md`. Root `AGENTS.md` stays with the Codex adapter.
- OpenClaw uses `USER.md`, `SOUL.md`, `MEMORY.md`, and dated `memory/YYYY-MM-DD.md` logs.
- Mem0 uses JSON exports with `memories[].memory`, `created_at`, `metadata`, and `categories`.
- Grok Bot / BOS use `user_profile`, `behavior`, `world`, and `workstream` facts with `(learned YYYY-MM-DD)` dates and entity headers.
- Portable notes often live in a plain `MEMORY.md`.

Switching tools usually means copy-paste, flattened rules, and lost dates. `memory-bridge` parses each format into one canonical document, then renders any target adapter.

```mermaid
flowchart LR
  CC[Claude Code] --> IR[Canonical IR v1.0]
  CU[Cursor] --> IR
  CX[Codex] --> IR
  CP[GitHub Copilot] --> IR
  WS[Windsurf] --> IR
  CL[Cline and Roo Code] --> IR
  AG[Antigravity] --> IR
  OC[OpenClaw] --> IR
  M0[Mem0] --> IR
  GB[Grok Bot and BOS] --> IR
  MD[Markdown] --> IR
  IR --> T[Any target adapter]
```

Canonical entries keep `id`, `category` (`profile`, `behavior`, `world`, `workstream`, `note`), `content`, optional `learnedAt` (`YYYY-MM-DD`), optional `source` (`adapter`, `path`, `section`), optional `tags`, and optional `entity` (`kind`, `name`). Deduplication is deterministic: the same category, entity, and normalized content collapse to one entry, keeping the earliest date. Converted Markdown files keep original provenance in `<!-- mb-source {...} -->` comments so a later hop does not overwrite `source` with the intermediate file.

## CLI Quick Start

Run the CLI with `npx` (no clone needed):

```bash
npx @syedbielal/membridge lint .
npx @syedbielal/membridge list-adapters
npx @syedbielal/membridge detect ./my-repo
npx @syedbielal/membridge convert --from claude-code --to cursor --input ./my-repo --dry-run
```

Install from GitHub:

```bash
npx github:SyedMuhammedBilal/memory-bridge lint .
```

Or install globally:

```bash
npm install -g @syedbielal/membridge
membridge list-adapters
```

A global install provides the `membridge` and `memory-bridge` commands. GitHub remains a direct alternative with `npx github:SyedMuhammedBilal/memory-bridge`. To install globally from GitHub, use `npm install -g --install-links github:SyedMuhammedBilal/memory-bridge`. `--install-links` copies the GitHub checkout into the global prefix. npm 10 and 11 otherwise symlink that checkout to a temporary clone and the `membridge` binary disappears. npm 12 disables git installs by default, so add `--allow-git=all` (and keep `--install-links` if you want the same copy behavior). On npm 12, prefix GitHub `npx` commands with `--allow-git=all`.

The unscoped `memory-bridge` name on the npm registry belongs to a different package. Use `npx @syedbielal/membridge`, `npx github:SyedMuhammedBilal/memory-bridge` as the direct GitHub alternative, or the globally installed `membridge` / `memory-bridge` binaries from this repository.

Against this repository’s samples:

```bash
npx @syedbielal/membridge list-adapters
npx @syedbielal/membridge detect examples/claude-code
npx @syedbielal/membridge inspect examples/grok-bot
npx @syedbielal/membridge lint examples/grok-bot --from grok-bot
npx @syedbielal/membridge lint . --json
npx @syedbielal/membridge diff --left examples/grok-bot --right examples/markdown --left-from grok-bot --right-from markdown
npx @syedbielal/membridge convert --from grok-bot --to copilot --input examples/grok-bot --dry-run
npx @syedbielal/membridge sync --source examples/grok-bot --target /tmp/harborlight-md --from grok-bot --to markdown --dry-run
```

Write converted files to a new directory:

```bash
npx @syedbielal/membridge convert \
  --from claude-code \
  --to cursor \
  --input examples/claude-code \
  --output /tmp/harborlight-cursor
```

The CLI refuses to overwrite existing files unless you pass `--force`. Use `--dry-run` to preview, and `--json` for machine-readable output. Pass `sync --fail-on-conflict` to stop before writing when source and target rules conflict; the CLI prints each pair (paths, sections, reason, and both contents) for human review and exits 1. `--force` does not skip that check. `--from` can be omitted on `inspect` and `convert` when detection has a single clear winner. For `lint`, omitting `--from` audits every strong tool format in the path (for example both `CLAUDE.md` and `AGENTS.md`) instead of silently picking one. Pass `--left-from` / `--right-from` or `--to` when a path is ambiguous.

## Before / After Demo

These commands and snippets were captured from this repository’s CLI against `examples/`.

Detect Claude Code memory:

```bash
memory-bridge detect examples/claude-code
```

```text
Detected formats in examples/claude-code:
- claude-code (95%): Found CLAUDE.md instructions.
    files: .claude/rules/testing.md, CLAUDE.md, MEMORY.md, memory/feedback_testing.md, memory/invoices.md, memory/user_role.md
- markdown (70%): Found portable MEMORY.md or markdown memory files.
    files: MEMORY.md, memory/feedback_testing.md, memory/invoices.md, memory/user_role.md
```

Inspect the Grok Bot sample:

```bash
memory-bridge inspect examples/grok-bot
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

Lint that same file:

```bash
memory-bridge lint examples/grok-bot --from grok-bot
```

```text
Lint examples/grok-bot (grok-bot)
Files: memory.md
Entries: 9
Findings: 4 (0 warn, 4 info)

[info] undated: Undated entry worth reviewing: The team works in America/Los_Angeles.
[info] undated: Undated entry worth reviewing: Use named exports. Do not add default exports.
[info] undated: Undated entry worth reviewing: Never commit secrets or `.env` files.
[info] undated: Undated entry worth reviewing: Demo codeword for conversion checks is `violet-kestrel`.
```

Diff Grok Bot memory against the portable Markdown sample:

```bash
memory-bridge diff --left examples/grok-bot --right examples/markdown --left-from grok-bot --right-from markdown
```

```text
Diff examples/grok-bot (grok-bot, 9 entries) → examples/markdown (markdown, 7 entries)
Only in left: 3
Only in right: 1
Shared: 6
Changed: 0

Only in left:
  - behavior: Never commit secrets or `.env` files.
  - profile: The team works in America/Los_Angeles.
  - world: (learned 2026-05-20) [Project: Harborlight] Harborlight invoices are generated nightly at 02:00 UTC.

Only in right:
  - note: Portable Harborlight memory.

Shared:
  - behavior: (learned 2026-04-02) Always run `npm test` before opening a pull request.
  - behavior: Use named exports. Do not add default exports.
  - note: Demo codeword for conversion checks is `violet-kestrel`.
  - profile: (learned 2026-03-12) The maintainer is a staff engineer who prefers concise PR summaries.
  - workstream: (learned 2026-12-20) Migrating Harborlight memories from Claude Code to other agents.
  - world: (learned 2026-06-01) [Person: Priya Shah] Priya Shah owns the billing ledger and reviews invoice PRs.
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
memory-bridge convert --from grok-bot --to codex --input examples/grok-bot --dry-run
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

Preview a merge sync into a new Markdown tree:

```bash
memory-bridge sync --source examples/markdown --target /tmp/mb-sync-preview --from markdown --to grok-bot --dry-run
```

```text
Sync examples/markdown (markdown) → /tmp/mb-sync-preview (grok-bot)
Strategy: merge
Source entries: 7
Target entries: 0
Result entries: 7
Added from source: 7
Kept from target: 0
Conflicts resolved: 0
Duplicates removed: 0
Dry run: no files written.
```

The same facts convert to Cursor rules, Claude Code memory, portable Markdown, or canonical JSON.

## Supported Adapters

| Adapter | Reads / writes |
| --- | --- |
| `claude-code` | `CLAUDE.md`, `CLAUDE.local.md`, `.claude/CLAUDE.md`, `.claude/rules/*.md`, `MEMORY.md`, topic files under `memory/` |
| `cursor` | `.cursor/rules/*.mdc` with YAML frontmatter (`description`, `globs`, `alwaysApply`) and legacy `.cursorrules` |
| `codex` | `AGENTS.md` / `AGENTS.override.md` with sectioned instructions and durable notes |
| `copilot` | `.github/copilot-instructions.md` and path-scoped `.github/instructions/*.instructions.md` (`applyTo`, `description`) |
| `windsurf` | `.windsurfrules` and `.windsurf/rules/*.md` (keeps `trigger`, `description`, `globs`) |
| `cline` | `.clinerules` (file or `.clinerules/*.md`) and Roo Code `.roo/rules/*.md` |
| `antigravity` | `.agents/rules/*.md` (`trigger`, `description`, `globs`), `GEMINI.md`, `.agents/GEMINI.md`, `.agents/AGENTS.md`, and legacy `.agent/rules/*.md` |
| `openclaw` | `USER.md`, `SOUL.md`, `MEMORY.md`, and dated `memory/YYYY-MM-DD.md` logs |
| `mem0` | Mem0 JSON exports (`memories[].memory`, `created_at`, `metadata`, `categories`, `user_id`) |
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
| `diff --left <path> --right <path> [--left-from <adapter>] [--right-from <adapter>] [--json]` | Compare two memory sources: only-left, only-right, shared, and changed entries |
| `sync --source <path> --target <path> [--from <adapter>] [--to <adapter>] [--strategy merge\|prefer-source\|prefer-target] [--fail-on-conflict] [--dry-run] [--force] [--json]` | Sync durable memories from source into target with overwrite protection. `--fail-on-conflict` prints conflicting rule pairs and exits 1 without writing, even if `--force` is passed |
| `lint <path> [--from <adapter>] [--stale-days <n>] [--strict] [--fix] [--dry-run] [--force] [--json] [--format text\|json\|github]` | Audit duplicates, stale time-bound facts, contradictions, and vague or undated entries. `--fix` collapses exact/near duplicates and strips placeholder noise; preview with `--dry-run`, write with `--force`. `--json` aliases `--format json`. `--format github` emits Actions annotations. |
| `list-adapters` | List adapters and the file patterns they recognize |

`--help` and `--version` are also supported. The process sets `process.exitCode` so piped output is not truncated.

## GitHub Action

Lint `CLAUDE.md`, `AGENTS.md`, `.cursor/rules/**`, `.github/copilot-instructions.md`, and Antigravity `.agents/rules/**` on every pull request. The action is prepared for GitHub Marketplace as **Memory Bridge Lint**. Pin a release tag rather than `@main`:

```yaml
on: pull_request
jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: SyedMuhammedBilal/memory-bridge@v0.5.1
        with:
          path: "."
          strict: "true"
```

`@v0.5.1` locks the workflow to that release. After Marketplace publishing, `@v0` can follow the latest 0.x tag. The composite action runs the committed `dist/cli.js` with `--format github` on Linux, macOS, and Windows (`shell: bash`) and needs Node.js 20+ on the runner. GitHub-hosted runners already include Node.js.

| Input | Default | CLI mapping |
| --- | --- | --- |
| `path` | `.` | `lint <path>` |
| `strict` | `true` | `--strict` (fail the job on warnings) |
| `stale-days` | empty | `--stale-days <n>` when set |
| `from` | empty | `--from <adapter>` when set; otherwise lint every strong tool format in the path |

| Output | Meaning |
| --- | --- |
| `warnings` | Warning-severity finding count |
| `info` | Info-severity finding count |
| `findings` | Total finding count |
| `summary` | Compact JSON `{ warnings, info, findings }` |

Outputs are written even when `--strict` fails the job, so a later step can read them with `if: always()`.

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
memory-bridge list-adapters
```

## Good First PRs

Welcome contributions: better round-trip fidelity for existing adapters, extra fixtures under `examples/`, and docs that show a real migration.

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, adapter rules, and the PR checklist.

## Development

```bash
git clone https://github.com/SyedMuhammedBilal/memory-bridge.git
cd memory-bridge
npm install
npm run typecheck
npm run build
npm test
node dist/cli.js list-adapters
```

`npm install` runs the `prepare` script and compiles `dist/cli.js`. The compiled CLI is also committed so GitHub installs still work when a global prepare step cannot see TypeScript. CI runs install, typecheck, build, and tests on Node.js 20 and 22.

To install the skill from a local checkout instead of `npx skills add`:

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

## License

MIT © 2026 Syed Belal
