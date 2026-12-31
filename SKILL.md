---
name: memory-bridge
description: Convert, diff, sync, and lint durable AI agent memory and behavioral rules across Claude Code, Cursor, Codex, GitHub Copilot, Windsurf, Cline/Roo Code, Antigravity, OpenClaw, Mem0, Grok Bot/BOS, and portable Markdown. Use when the user asks to migrate, sync, inspect, compare, audit, or convert CLAUDE.md, MEMORY.md, .cursor/rules, .cursorrules, AGENTS.md, .github/copilot-instructions.md, .windsurfrules, .clinerules, Antigravity .agents/rules or GEMINI.md, OpenClaw USER.md/SOUL.md, Mem0 JSON, or Grok Bot memory.
license: MIT
compatibility: Requires Node.js 20+. Run the CLI with `npx @syedbielal/membridge`, `npx skills add SyedMuhammedBilal/memory-bridge`, `npx github:SyedMuhammedBilal/memory-bridge`, `npm install -g @syedbielal/membridge`, or `node dist/cli.js` from a local checkout. The unscoped npm package named memory-bridge is a different tool.
---

# memory-bridge

Use this skill to inspect, compare, sync, lint, or convert durable memory and rules between agent ecosystems. Prefer `npx @syedbielal/membridge lint .`, `npx skills add SyedMuhammedBilal/memory-bridge`, the globally installed `membridge` binary, or the local CLI in this repository. `npx github:SyedMuhammedBilal/memory-bridge` remains the direct GitHub alternative. Do not invent a new memory format when an adapter already exists.

## When to use

- The user wants to move memories or rules from one agent to another.
- The user asks what memory files exist in a project.
- The user wants a preview before writing converted or synced files.
- The user wants to compare two memory sources or audit a memory file for duplicates, stale facts, or contradictions.
- The user wants canonical JSON (`schemaVersion: "1.0"`) as a portable snapshot.

## Setup

Requires Node.js 20+. Prefer `npx @syedbielal/membridge`. The unscoped npm package named memory-bridge is unrelated.

Without a clone:

```bash
npx skills add SyedMuhammedBilal/memory-bridge
npx @syedbielal/membridge lint .
npx @syedbielal/membridge --help
npx @syedbielal/membridge list-adapters
```

Direct GitHub alternative:

```bash
npx github:SyedMuhammedBilal/memory-bridge lint .
```

On npm 12, add `--allow-git=all` to GitHub `npx` commands. For a global install, use `npm install -g @syedbielal/membridge`, which provides the `membridge` and `memory-bridge` commands. GitHub global install remains `npm install -g --install-links github:SyedMuhammedBilal/memory-bridge`.

From a local checkout, `npm install` runs `prepare` and compiles `dist/cli.js`:

```bash
npm install
node dist/cli.js --help
```

If `dist/cli.js` is missing, run `npm install` or `npm run build` first. Do not publish the package.

## Workflow

In the commands below, `membridge` means `npx @syedbielal/membridge`, `npx github:SyedMuhammedBilal/memory-bridge`, the globally installed binary, or `node dist/cli.js` from a built checkout.

1. Detect formats in the source path:

```bash
membridge detect <path>
```

2. Inspect entries, categories, dates, and duplicates:

```bash
membridge inspect <path> --from <adapter>
```

3. Run the 2-stage semantic audit before migrating:

Stage 1 — deterministic CLI lint (duplicates, stale dates, direct negations, multi-tool conflicts):

```bash
membridge lint . --json
membridge lint <path> --from <adapter>
membridge lint <path> --stale-days 90 --json
membridge lint <path> --strict
```

`--stale-days` must be a non-negative integer; invalid or missing values exit 1. The stale check is inclusive (`age >= --stale-days`). `--strict` exits 1 when lint reports warnings. Findings include the source file and section. If `--from` is omitted and the directory has more than one tool format, lint reads all of them.

Optional deterministic cleanup (duplicates and placeholder noise only):

```bash
membridge lint . --fix --dry-run --json
membridge lint . --fix --force
```

`--fix` keeps the earliest `(learned YYYY-MM-DD)` date, preserves original `<!-- mb-source {...} -->` provenance comments, and does not drop unique facts or guess on contradictions. Preview with `--dry-run`. Writing requires `--force`.

Stage 2 — host-agent semantic review. Feed the canonical IR into the current coding agent (Claude Code, Cursor, Codex, Copilot, Antigravity, Grok Bot/BOS). Do not call an extra LLM API from the CLI.

```bash
membridge inspect . --json
membridge lint . --json
```

Ask the host agent to apply this rubric to the IR and Stage 1 findings:

- Flag workflow policies that conflict even when the wording is not a direct negation.
- Flag architecture decisions that later entries obsolete.
- Flag milestones or workstream facts that are stale relative to newer dated entries.
- Keep unique user facts. Do not invent replacements for contradictions; report both sides and ask the user.

4. Compare two memory sources:

```bash
membridge diff --left <path> --right <path> --left-from <adapter> --right-from <adapter>
```

`--left-from` and `--right-from` can be omitted when detection has a single clear winner.

5. Preview a conversion or sync. Always dry-run before writing:

```bash
membridge convert --from <adapter> --to <adapter> --input <path> --dry-run
membridge sync --source <path> --target <path> --from <adapter> --to <adapter> --dry-run
```

6. Write output only after the preview looks right. The CLI refuses to overwrite existing files unless `--force` is passed:

```bash
membridge convert --from <adapter> --to <adapter> --input <path> --output <path>
membridge sync --source <path> --target <path> --strategy merge --force
```

If source and target may disagree, run a human-review sync first. `--fail-on-conflict` prints each conflicting pair and exits 1 without writing, even when `--force` is also passed:

```bash
membridge sync --source <path> --target <path> --from <adapter> --to <adapter> --fail-on-conflict --json
```

Sync strategies:

- `merge` (default): keep unique entries from both sides and deduplicate deterministically
- `prefer-source`: on conflicting keys/entities, keep the source fact
- `prefer-target`: on conflicting keys/entities, keep the target fact
- `--fail-on-conflict`: do not apply any strategy write when conflicting rule pairs exist; review the printed pairs first

7. Re-inspect the output and tell the user what was preserved: dates, categories, entities, and provenance.

## Adapters

| Adapter | Reads / writes |
| --- | --- |
| `claude-code` | `CLAUDE.md`, `.claude/rules/*.md`, `MEMORY.md`, topic memory files |
| `cursor` | `.cursor/rules/*.mdc` (keeps `description`, `globs`, `alwaysApply`) and `.cursorrules` |
| `copilot` | `.github/copilot-instructions.md` and `.github/instructions/*.instructions.md` (keeps `applyTo`, `description`) |
| `windsurf` | `.windsurfrules` and `.windsurf/rules/*.md` (keeps `trigger`, `description`, `globs`) |
| `cline` | `.clinerules` (file or directory) and `.roo/rules/*.md` |
| `antigravity` | `.agents/rules/*.md` (keeps `trigger`, `description`, `globs`), `GEMINI.md`, `.agents/GEMINI.md`, `.agents/AGENTS.md`, and legacy `.agent/rules/*.md`. Root `AGENTS.md` stays with `codex`. |
| `codex` | `AGENTS.md` sectioned instructions and durable notes |
| `openclaw` | `USER.md`, `SOUL.md`, `MEMORY.md`, and dated `memory/YYYY-MM-DD.md` logs |
| `mem0` | Mem0 JSON memory exports (`memories[].memory`, `created_at`, `metadata`) |
| `grok-bot` | Grok Bot / BOS memory: `user_profile`, `behavior`, `world`, `workstream`, `(learned YYYY-MM-DD)`, entity headers |
| `markdown` | Portable `MEMORY.md` and markdown memory folders |
| `json` | Canonical intermediate representation |

Run `membridge list-adapters` for the current registry.

## Safety

- Never overwrite existing files unless the user explicitly wants that and you pass `--force`.
- Prefer `--dry-run` and show the preview.
- Prefer `sync --fail-on-conflict` when source and target rules may disagree. Show both sides and ask the user; do not write, even with `--force`, until the conflict is resolved.
- Keep `(learned YYYY-MM-DD)` dates when the source has them.
- Keep categories (`profile`, `behavior`, `world`, `workstream`, `note`) instead of flattening everything into generic notes.
- Keep original `source.adapter`, `source.path`, and `source.section` across conversions. Adapters store that provenance in HTML comments and restore it on read.
- If detection is ambiguous, run `inspect` or pass `--from` / `--left-from` / `--right-from` / `--to`.
- Do not delete the source memory files.
- Treat `lint` findings as review items. `lint --fix` may collapse exact/near duplicates and strip placeholder noise; do not silently drop other entries unless the user asks.

## Canonical document

Every conversion goes through:

```json
{
  "schemaVersion": "1.0",
  "entries": [
    {
      "id": "mb_…",
      "category": "behavior",
      "content": "Always run npm test before opening a pull request.",
      "learnedAt": "2026-04-02",
      "source": { "adapter": "claude-code", "path": "CLAUDE.md", "section": "Behavior" }
    }
  ]
}
```

Use `--json` when another tool needs the intermediate representation, a diff, a sync plan, conflict pairs, or lint findings.
