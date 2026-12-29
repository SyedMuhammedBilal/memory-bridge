---
name: memory-bridge
description: Convert, diff, sync, and lint durable AI agent memory and behavioral rules across Claude Code, Cursor, Codex, Grok Bot/BOS, and portable Markdown. Use when the user asks to migrate, sync, inspect, compare, audit, or convert CLAUDE.md, MEMORY.md, .cursor/rules, .cursorrules, AGENTS.md, or Grok Bot memory.
license: MIT
compatibility: Requires Node.js 20+ and a local checkout of memory-bridge. The CLI is not published to npm yet.
---

# memory-bridge

Use this skill to inspect, compare, sync, lint, or convert durable memory and rules between agent ecosystems. Prefer the local CLI in this repository. Do not invent a new memory format when an adapter already exists.

## When to use

- The user wants to move memories or rules from one agent to another.
- The user asks what memory files exist in a project.
- The user wants a preview before writing converted or synced files.
- The user wants to compare two memory sources or audit a memory file for duplicates, stale facts, or contradictions.
- The user wants canonical JSON (`schemaVersion: "1.0"`) as a portable snapshot.

## Setup

This package is not on npm yet. From a local checkout:

```bash
npm install
npm run build
node dist/cli.js --help
```

If `dist/cli.js` is missing, build first. Do not publish the package.

## Workflow

1. Detect formats in the source path:

```bash
node dist/cli.js detect <path>
```

2. Inspect entries, categories, dates, and duplicates:

```bash
node dist/cli.js inspect <path> --from <adapter>
```

3. Audit a memory file before migrating it:

```bash
node dist/cli.js lint <path> --from <adapter>
node dist/cli.js lint <path> --stale-days 90 --json
```

4. Compare two memory sources:

```bash
node dist/cli.js diff --left <path> --right <path> --left-from <adapter> --right-from <adapter>
```

`--left-from` and `--right-from` can be omitted when detection has a single clear winner.

5. Preview a conversion or sync. Always dry-run before writing:

```bash
node dist/cli.js convert --from <adapter> --to <adapter> --input <path> --dry-run
node dist/cli.js sync --source <path> --target <path> --from <adapter> --to <adapter> --dry-run
```

6. Write output only after the preview looks right. The CLI refuses to overwrite existing files unless `--force` is passed:

```bash
node dist/cli.js convert --from <adapter> --to <adapter> --input <path> --output <path>
node dist/cli.js sync --source <path> --target <path> --strategy merge --force
```

Sync strategies:

- `merge` (default): keep unique entries from both sides and deduplicate deterministically
- `prefer-source`: on conflicting keys/entities, keep the source fact
- `prefer-target`: on conflicting keys/entities, keep the target fact

7. Re-inspect the output and tell the user what was preserved: dates, categories, entities, and provenance.

## Adapters

| Adapter | Reads / writes |
| --- | --- |
| `claude-code` | `CLAUDE.md`, `.claude/rules/*.md`, `MEMORY.md`, topic memory files |
| `cursor` | `.cursor/rules/*.mdc` (keeps `description`, `globs`, `alwaysApply`) and `.cursorrules` |
| `codex` | `AGENTS.md` sectioned instructions and durable notes |
| `grok-bot` | Grok Bot / BOS memory: `user_profile`, `behavior`, `world`, `workstream`, `(learned YYYY-MM-DD)`, entity headers |
| `markdown` | Portable `MEMORY.md` and markdown memory folders |
| `json` | Canonical intermediate representation |

Run `node dist/cli.js list-adapters` for the current registry.

## Safety

- Never overwrite existing files unless the user explicitly wants that and you pass `--force`.
- Prefer `--dry-run` and show the preview.
- Keep `(learned YYYY-MM-DD)` dates when the source has them.
- Keep categories (`profile`, `behavior`, `world`, `workstream`, `note`) instead of flattening everything into generic notes.
- If detection is ambiguous, run `inspect` or pass `--from` / `--left-from` / `--right-from` / `--to`.
- Do not delete the source memory files.
- Treat `lint` findings as review items. Do not silently drop entries unless the user asks.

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

Use `--json` when another tool needs the intermediate representation, a diff, a sync plan, or lint findings.
