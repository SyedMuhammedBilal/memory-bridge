import { normalizeContent } from "./ids.js";
const STOP_WORDS = new Set([
    "a",
    "an",
    "the",
    "and",
    "or",
    "to",
    "of",
    "in",
    "on",
    "for",
    "with",
    "is",
    "are",
    "be",
    "by",
    "at",
    "as",
]);
export function tokenize(content) {
    return normalizeContent(content)
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}
export function jaccardSimilarity(left, right) {
    const a = new Set(tokenize(left));
    const b = new Set(tokenize(right));
    if (a.size === 0 && b.size === 0) {
        return normalizeContent(left) === normalizeContent(right) ? 1 : 0;
    }
    let intersection = 0;
    for (const token of a) {
        if (b.has(token))
            intersection += 1;
    }
    const union = a.size + b.size - intersection;
    return union === 0 ? 0 : intersection / union;
}
export function isExactDuplicate(left, right) {
    return normalizeContent(left) === normalizeContent(right);
}
export function isNearDuplicate(left, right) {
    if (isExactDuplicate(left, right))
        return false;
    const score = jaccardSimilarity(left, right);
    if (score >= 0.75)
        return true;
    const a = normalizeContent(left);
    const b = normalizeContent(right);
    if (a.length >= 12 && b.length >= 12 && (a.includes(b) || b.includes(a))) {
        return true;
    }
    return false;
}
export function topicKey(category, entityKind, entityName) {
    const kind = entityKind?.trim().toLowerCase() ?? "";
    const name = entityName?.trim().toLowerCase() ?? "";
    return `${category}|${kind}:${name}`;
}
//# sourceMappingURL=similarity.js.map