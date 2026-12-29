# Examples

These folders are realistic Harborlight project memories. After `npm install && npm run build`:

```bash
node dist/cli.js detect examples/claude-code
node dist/cli.js inspect examples/grok-bot --json
node dist/cli.js lint examples/grok-bot --from grok-bot
node dist/cli.js diff --left examples/grok-bot --right examples/markdown --left-from grok-bot --right-from markdown
node dist/cli.js convert --from claude-code --to grok-bot --input examples/claude-code --dry-run
node dist/cli.js sync --source examples/markdown --target /tmp/harborlight-grok --from markdown --to grok-bot --dry-run
node dist/cli.js convert --from cursor --to codex --input examples/cursor --output /tmp/harborlight-codex --force
```
