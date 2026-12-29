import { collectInput } from "./collect.js";
import { detectContext, pickAdapter } from "./detect.js";
import { normalizeDocument } from "./normalize.js";
import { getAdapter } from "./registry.js";
export async function convertMemory(options) {
    const context = await collectInput(options.input);
    const fromName = options.from ?? pickAdapter(detectContext(context)).adapter;
    const from = getAdapter(fromName);
    const to = getAdapter(options.to);
    const parsed = from.parse(context);
    const normalized = normalizeDocument(parsed);
    const rendered = to.render(normalized.document);
    return {
        from: from.name,
        to: to.name,
        input: options.input,
        document: normalized.document,
        files: rendered.files,
        duplicatesRemoved: normalized.duplicates.reduce((sum, group) => sum + Math.max(0, group.ids.length - 1), 0),
    };
}
//# sourceMappingURL=convert.js.map