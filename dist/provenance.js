const MB_SOURCE_COMMENT = /<!--\s*mb-source\s+(\{.*?\})\s*-->/i;
const LEGACY_SOURCE_COMMENT = /<!--\s*source:\s*(\S+)\s+(\S+)(?:\s+#\s*(.+?))?\s*-->/i;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
export function formatSourceComment(source) {
    if (!source)
        return "";
    const payload = {
        adapter: source.adapter,
        path: source.path,
    };
    if (source.section)
        payload.section = source.section;
    return ` <!-- mb-source ${JSON.stringify(payload)} -->`;
}
export function parseSourceComment(text) {
    const modern = text.match(MB_SOURCE_COMMENT);
    if (modern?.[1]) {
        try {
            const parsed = JSON.parse(modern[1]);
            if (typeof parsed.adapter === "string" &&
                parsed.adapter.trim() !== "" &&
                typeof parsed.path === "string" &&
                parsed.path.trim() !== "") {
                const source = {
                    adapter: parsed.adapter.trim(),
                    path: parsed.path.trim(),
                };
                if (typeof parsed.section === "string" && parsed.section.trim() !== "") {
                    source.section = parsed.section.trim();
                }
                return source;
            }
        }
        catch {
            // Fall through to the legacy comment form.
        }
    }
    const legacy = text.match(LEGACY_SOURCE_COMMENT);
    if (!legacy?.[1] || !legacy[2])
        return undefined;
    const source = {
        adapter: legacy[1],
        path: legacy[2],
    };
    const section = legacy[3]?.trim();
    if (section)
        source.section = section;
    return source;
}
export function stripHtmlComments(text) {
    return text.replace(HTML_COMMENT, " ").replace(/\s+/g, " ").trim();
}
export function isHtmlCommentOnly(text) {
    return stripHtmlComments(text) === "" && /<!--/.test(text);
}
const GENERATED_LINES = [
    /^project instructions converted by memory-bridge\.?$/i,
    /^index of durable memories converted by memory-bridge\.?$/i,
    /^durable instructions and notes converted by memory-bridge\.?$/i,
    /^grok bot \/ bos memory converted by memory-bridge\.?$/i,
    /^portable markdown memory converted by memory-bridge\.?$/i,
    /^cursor rules converted by memory-bridge\.?$/i,
    /^repository instructions converted by memory-bridge\.?$/i,
    /^windsurf rules converted by memory-bridge\.?$/i,
    /^cline rules converted by memory-bridge\.?$/i,
    /^antigravity rules converted by memory-bridge\.?$/i,
    /^gemini rules converted by memory-bridge\.?$/i,
    /^cline (profile|behavior|world|workstream|notes) converted by memory-bridge\.?$/i,
    /^user profile converted by memory-bridge\.?$/i,
    /^agent behavior converted by memory-bridge\.?$/i,
    /^durable notes converted by memory-bridge\.?$/i,
    /^daily memory converted by memory-bridge\.?$/i,
    /^no converted entries in this rule\.?$/i,
    /^no world, workstream, or note memories\.?$/i,
    /^follow existing project conventions\.?$/i,
    /^\(none\)$/i,
];
export function isGeneratedPlaceholder(text) {
    const trimmed = stripHtmlComments(text).replace(/^\s*(?:[-*+]|\d+\.)\s+/, "");
    return GENERATED_LINES.some((pattern) => pattern.test(trimmed));
}
const ENTITY_PREFIX = /^\[([^:\]]+):\s*([^\]]+)\]\s*(.*)$/;
export function extractEntityPrefix(content) {
    const match = content.trim().match(ENTITY_PREFIX);
    if (!match?.[1] || !match[2])
        return { content };
    const kind = match[1].trim();
    const name = match[2].trim();
    const rest = (match[3] ?? "").trim();
    if (kind === "" || name === "" || rest === "")
        return { content };
    return { content: rest, entity: { kind, name } };
}
//# sourceMappingURL=provenance.js.map