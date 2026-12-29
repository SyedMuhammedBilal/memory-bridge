# Examples

These folders are realistic Harborlight project memories. After installing the skill or running `npx membridge`:

```bash
npx membridge detect examples/claude-code
npx membridge inspect examples/grok-bot --json
npx membridge lint examples/grok-bot --from grok-bot
npx membridge lint examples/copilot --from copilot
npx membridge diff --left examples/grok-bot --right examples/markdown --left-from grok-bot --right-from markdown
npx membridge convert --from claude-code --to grok-bot --input examples/claude-code --dry-run
npx membridge sync --source examples/markdown --target /tmp/harborlight-grok --from markdown --to grok-bot --dry-run
npx membridge convert --from cursor --to copilot --input examples/cursor --output /tmp/harborlight-copilot --force
```
