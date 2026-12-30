# Examples

These folders are realistic Harborlight project memories. After installing the skill or running `npx @syedbielal/membridge`:

```bash
npx @syedbielal/membridge detect examples/claude-code
npx @syedbielal/membridge inspect examples/grok-bot --json
npx @syedbielal/membridge lint examples/grok-bot --from grok-bot
npx @syedbielal/membridge lint examples/copilot --from copilot
npx @syedbielal/membridge diff --left examples/grok-bot --right examples/markdown --left-from grok-bot --right-from markdown
npx @syedbielal/membridge convert --from claude-code --to grok-bot --input examples/claude-code --dry-run
npx @syedbielal/membridge sync --source examples/markdown --target /tmp/harborlight-grok --from markdown --to grok-bot --dry-run
npx @syedbielal/membridge convert --from cursor --to copilot --input examples/cursor --output /tmp/harborlight-copilot --force
npx @syedbielal/membridge detect examples/windsurf
npx @syedbielal/membridge detect examples/antigravity
npx @syedbielal/membridge convert --from antigravity --to codex --input examples/antigravity --dry-run
npx @syedbielal/membridge inspect examples/openclaw --from openclaw
npx @syedbielal/membridge convert --from mem0 --to cline --input examples/mem0 --dry-run
```
