# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Windsurf adapter for `.windsurfrules` and `.windsurf/rules/*.md`.
- Cline / Roo Code adapter for `.clinerules` and `.roo/rules/*.md`.
- OpenClaw adapter for `USER.md`, `SOUL.md`, `MEMORY.md`, and dated `memory/YYYY-MM-DD.md` logs.
- Mem0 JSON adapter for `{ memories: [...] }` exports and top-level memory arrays.

### Fixed

- Set `compilerOptions.types` to `["node"]` so TypeScript 7 still loads `@types/node`.

### Changed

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

[Unreleased]: https://github.com/SyedMuhammedBilal/memory-bridge/compare/v0.2.1...HEAD
[0.2.1]: https://github.com/SyedMuhammedBilal/memory-bridge/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/SyedMuhammedBilal/memory-bridge/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/SyedMuhammedBilal/memory-bridge/releases/tag/v0.1.1
[0.1.0]: https://github.com/SyedMuhammedBilal/memory-bridge/commit/afcef5c
