# Examples

These folders are realistic Harborlight project memories. After `npm install && npm run build`:

```bash
node dist/cli.js detect examples/claude-code
node dist/cli.js inspect examples/grok-bot --json
node dist/cli.js convert --from claude-code --to grok-bot --input examples/claude-code --dry-run
node dist/cli.js convert --from cursor --to codex --input examples/cursor --output /tmp/harborlight-codex --force
```
