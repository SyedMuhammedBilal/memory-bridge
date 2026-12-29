import { createHash } from "node:crypto";
export function normalizeContent(content) {
    return content.replace(/\s+/g, " ").trim().toLowerCase();
}
export function entityKey(entity) {
    if (!entity)
        return "";
    return `${entity.kind.trim().toLowerCase()}:${entity.name.trim().toLowerCase()}`;
}
export function dedupeKey(category, content, entity) {
    return `${category}|${entityKey(entity)}|${normalizeContent(content)}`;
}
export function stableId(category, content, entity) {
    const digest = createHash("sha256")
        .update(dedupeKey(category, content, entity))
        .digest("hex")
        .slice(0, 12);
    return `mb_${digest}`;
}
//# sourceMappingURL=ids.js.map