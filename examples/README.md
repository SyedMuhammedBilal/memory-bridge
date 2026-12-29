# Examples

These folders are realistic Harborlight project memories. After a global install (`npm install -g github:SyedMuhammedBilal/memory-bridge`) or `npm install` in a local checkout:

```bash
memory-bridge detect examples/claude-code
memory-bridge inspect examples/grok-bot --json
memory-bridge lint examples/grok-bot --from grok-bot
memory-bridge diff --left examples/grok-bot --right examples/markdown --left-from grok-bot --right-from markdown
memory-bridge convert --from claude-code --to grok-bot --input examples/claude-code --dry-run
memory-bridge sync --source examples/markdown --target /tmp/harborlight-grok --from markdown --to grok-bot --dry-run
memory-bridge convert --from cursor --to codex --input examples/cursor --output /tmp/harborlight-codex --force
```
