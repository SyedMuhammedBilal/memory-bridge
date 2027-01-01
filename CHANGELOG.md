# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.5.1] - 2027-01-01

### Fixed

- `lint` stale-path and missing-script checks now understand monorepos: scripts and files are resolved against workspace `package.json` roots from `workspaces` / `pnpm-workspace.yaml` (or a bounded `packages/*` `apps/*` `libs/*` scan), and against the directory that contains the rule file.
- `lint` no longer treats GitHub `owner/repo` slugs, conventional branch prefixes, bare file extensions, scheme-less URLs, or trailing punctuation as missing repo paths.
- `lint` skips stale-path warnings when the surrounding clause says the path should not be added or was removed, while still flagging active instructions that point at missing files.
- Generic `README.md` files, including root `README.md` and `**/memory/README.md`, are no longer classified as Markdown, Claude Code, or Grok Bot memory during directory scans. Directly targeting `README.md` still auto-detects and parses the file.

## [0.5.0] - 2027-01-01

### Added

- `lint` reports `stale` warnings for backticked repo paths that no longer exist and for `npm run` / `pnpm run` / `yarn run` scripts missing from `package.json`. These are warnings, so `--strict` and the GitHub Action can now fail on them.

### Fixed

- `npm test` isolates `npm publish --dry-run` in a temporary copy so the publish check no longer rewrites `dist/` while other tests import those files.

## [0.4.1] - 2026-12-31

### Added

- `sync --fail-on-conflict` stops before writing when source and target contain conflicting rules, prints each pair for human review, and exits 1. `--force` does not override this check. Programmatic callers can pass `failOnConflict` to `syncMemory`.

## [0.4.0] - 2026-12-30

### Added

- Antigravity adapter for `.agents/rules/*.md` (YAML `trigger` / `description` / `globs` frontmatter), standalone `GEMINI.md`, `.agents/GEMINI.md`, `.agents/AGENTS.md`, and legacy `.agent/rules/*.md`. Root `AGENTS.md` remains owned by the Codex adapter so Claude Code, Codex, and Antigravity can coexist in one repository.

### Changed

- Keep the README CI badge on Ubuntu and Windows. The macOS action smoke test now runs from a separate weekly and `workflow_dispatch` workflow so `macos-latest` runner queue timeouts cannot fail `ci.yml`.

## [0.3.1] - 2026-12-30

### Fixed

- `lint` no longer reports exact or near duplicates for identical rules that exist across different adapters after `sync`. Repeats inside the same adapter are still flagged, including `--strict`.

### Changed

- Add the membridge logo at `assets/logo.png` and show it at the top of the README.
- Prepare the GitHub Action for Marketplace: unique name, Marketplace branding, injection-safe inputs, lint count outputs, and a version-pinned README example.

## [0.3.0] - 2026-12-30

### Added

- Windsurf adapter for `.windsurfrules` and `.windsurf/rules/*.md` (closes #2).
- Cline / Roo Code adapter for `.clinerules` and `.roo/rules/*.md` (closes #3).
- OpenClaw adapter for `USER.md`, `SOUL.md`, `MEMORY.md`, and dated `memory/YYYY-MM-DD.md` logs (closes #4).
- Mem0 JSON export/import for `{ memories: [...] }` objects and top-level memory arrays (closes #5).

### Fixed

- Mem0-aware `lint --fix` rewrites Mem0 JSON in Mem0 format instead of canonical IR.
- Collect extensionless `.windsurfrules` and `.clinerules` rule files.
- Set `compilerOptions.types` to `["node"]` so TypeScript 7 still loads `@types/node`.

### Changed

- Upgrade `typescript` from 5.9.3 to 7.1.2.
- Bump `actions/checkout` to v7 in CI.
- Point the npm package, docs, and install commands at `@syedbielal/membridge`.
- Add a GitHub Release workflow that publishes `@syedbielal/membridge` with npm provenance.

## [0.2.1] - 2026-12-29

### Fixed

- Canonicalize `package.json` `bin` paths to `dist/cli.js` so `npm publish` keeps the `membridge` and `memory-bridge` commands.

### Added

- Publish guard: `tests/publish.test.ts` and a CI `npm publish --dry-run` check that fail on bin warnings.

## [0.2.0] - 2026-12-29

### Added

- Publish-ready `@syedbielal/membridge` package with `membridge` and `memory-bridge` CLI aliases.
- Deterministic `lint --fix` with `--dry-run` preview and `--force` write.
- 2-stage semantic lint: CLI findings plus a host-agent review rubric in `SKILL.md`.
- GitHub Action and `lint --format github` annotations for pull requests.
- GitHub Copilot adapter for `.github/copilot-instructions.md` and `.github/instructions/*.instructions.md`.

## [0.1.1] - 2026-12-29

### Fixed

- Preserve original `source.adapter`, `source.path`, and `source.section` across convert and sync hops.
- Round-trip generated artifacts without re-parsing source comments, index lines, `- (none)` placeholders, or duplicate Markdown entries.

### Added

- `lint --strict` exits 1 on warnings.
- Multi-tool lint when `--from` is omitted and a directory contains more than one tool format.

## [0.1.0] - 2026-12-29

### Added

- Initial `memory-bridge` agent skill and CLI.
- Canonical IR (`schemaVersion: "1.0"`) with detect, inspect, convert, diff, sync, and lint.
- Adapters for Claude Code, Cursor, Codex, Grok Bot / BOS, portable Markdown, and canonical JSON.

[Unreleased]: https://github.com/SyedMuhammedBilal/memory-bridge/compare/v0.5.1...HEAD
[0.5.1]: https://github.com/SyedMuhammedBilal/memory-bridge/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/SyedMuhammedBilal/memory-bridge/compare/v0.4.1...v0.5.0
[0.4.1]: https://github.com/SyedMuhammedBilal/memory-bridge/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/SyedMuhammedBilal/memory-bridge/compare/v0.3.1...v0.4.0
[0.3.1]: https://github.com/SyedMuhammedBilal/memory-bridge/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/SyedMuhammedBilal/memory-bridge/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/SyedMuhammedBilal/memory-bridge/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/SyedMuhammedBilal/memory-bridge/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/SyedMuhammedBilal/memory-bridge/releases/tag/v0.1.1
[0.1.0]: https://github.com/SyedMuhammedBilal/memory-bridge/commit/afcef5c
