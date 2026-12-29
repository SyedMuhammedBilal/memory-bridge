import { collectInput } from "./collect.js";
import { detectContext, pickAdapter } from "./detect.js";
import { normalizeDocument } from "./normalize.js";
import { getAdapter } from "./registry.js";
export async function loadMemory(inputPath, from, flagName = "--from") {
    const context = await collectInput(inputPath);
    const adapterName = from ?? pickAdapter(detectContext(context), flagName).adapter;
    const adapter = getAdapter(adapterName);
    const raw = adapter.parse(context);
    const normalized = normalizeDocument(raw);
    return {
        adapter: adapter.name,
        path: inputPath,
        files: adapter.detect(context)?.files ??
            context.files.map((file) => file.relativePath),
        raw,
        normalized,
    };
}
export function documentOf(loaded) {
    return loaded.normalized.document;
}
//# sourceMappingURL=load.js.map