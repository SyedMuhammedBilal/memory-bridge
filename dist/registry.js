import { antigravityAdapter } from "./adapters/antigravity.js";
import { claudeCodeAdapter } from "./adapters/claude-code.js";
import { clineAdapter } from "./adapters/cline.js";
import { codexAdapter } from "./adapters/codex.js";
import { copilotAdapter } from "./adapters/copilot.js";
import { cursorAdapter } from "./adapters/cursor.js";
import { grokBotAdapter } from "./adapters/grok-bot.js";
import { jsonAdapter } from "./adapters/json.js";
import { markdownAdapter } from "./adapters/markdown.js";
import { mem0Adapter } from "./adapters/mem0.js";
import { openclawAdapter } from "./adapters/openclaw.js";
import { windsurfAdapter } from "./adapters/windsurf.js";
const adapters = [
    jsonAdapter,
    mem0Adapter,
    claudeCodeAdapter,
    cursorAdapter,
    copilotAdapter,
    windsurfAdapter,
    clineAdapter,
    antigravityAdapter,
    codexAdapter,
    openclawAdapter,
    grokBotAdapter,
    markdownAdapter,
];
export function listAdapters() {
    return [...adapters];
}
export function getAdapter(name) {
    const adapter = adapters.find((item) => item.name.toLowerCase() === name.trim().toLowerCase());
    if (!adapter) {
        const known = adapters.map((item) => item.name).join(", ");
        throw new Error(`Unknown adapter "${name}". Available adapters: ${known}.`);
    }
    return adapter;
}
export function registerAdapter(adapter) {
    const index = adapters.findIndex((item) => item.name === adapter.name);
    if (index === -1) {
        adapters.push(adapter);
        return;
    }
    adapters[index] = adapter;
}
//# sourceMappingURL=registry.js.map