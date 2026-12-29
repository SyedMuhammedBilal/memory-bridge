import { formatLearnedPrefix } from "./markdown.js";
import { formatSourceComment } from "./provenance.js";
export function formatEntryLine(entry, options = {}) {
    const entity = options.entityPrefix && entry.entity
        ? `[${entry.entity.kind}: ${entry.entity.name}] `
        : "";
    return `- ${formatLearnedPrefix(entry.learnedAt)}${entity}${entry.content}${formatSourceComment(entry.source)}`;
}
//# sourceMappingURL=render.js.map