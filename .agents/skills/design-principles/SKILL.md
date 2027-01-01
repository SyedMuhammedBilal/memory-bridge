---
name: design-principles
description: Hard invariants and tradeoffs for memory-bridge. Read before changing adapters, sync, or conflict handling.
---

# Design principles

## Invariants
- Never silently overwrite conflicting rules. Surface conflicts; `--fail-on-conflict` must fail.
- Defaults are non-destructive. Writes are opt-in; `--dry-run` writes nothing.
- Heuristics are deterministic and non-LLM. Same input, same output.
- Adapters are isolated. No adapter imports another; shared logic lives in common code.
- Cross-tool synced rules are intentional, not duplicates. Do not dedupe across adapters.
- Always `npx @syedbielal/membridge`. Never bare `npx memory-bridge`.

## Tradeoffs
- Lossy conversion: warn, don't drop silently.
- Prefer a clear error over a guess.
- Fixtures and examples are contracts; change them only with the behavior.
