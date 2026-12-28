---
name: memory-bridge
description: Convert durable AI agent memory and behavioral rules across Claude Code, Cursor, Codex, Grok Bot/BOS, and portable Markdown. Use when the user asks to migrate, sync, inspect, or convert CLAUDE.md, MEMORY.md, .cursor/rules, .cursorrules, AGENTS.md, or Grok Bot memory.
license: MIT
compatibility: Requires Node.js 20+ and a local checkout of memory-bridge. The CLI is not published to npm yet.
---

# memory-bridge

Use this skill to inspect or convert durable memory and rules between agent ecosystems. Prefer the local CLI in this repository. Do not invent a new memory format when an adapter already exists.

## When to use

- The user wants to move memories or rules from one agent to another.
- The user asks what memory files exist in a project.
- The user wants a preview before writing converted files.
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

3. Preview the conversion. Always dry-run before writing:

```bash
node dist/cli.js convert --from <adapter> --to <adapter> --input <path> --dry-run
```

4. Write output only after the preview looks right. The CLI refuses to overwrite existing files unless `--force` is passed:

```bash
node dist/cli.js convert --from <adapter> --to <adapter> --input <path> --output <path>
```

5. Re-inspect the output and tell the user what was preserved: dates, categories, entities, and provenance.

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
- If detection is ambiguous, run `inspect` and ask which `--from` adapter to use.
- Do not delete the source memory files.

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

Use `--json` when another tool needs the intermediate representation.
