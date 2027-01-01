import { isDirectFileTarget } from "../collect.js";
import { parseMarkdownFile, documentFromEntries } from "../parse-helpers.js";
import { basenamePosix, isGenericReadme, normalizeRelative } from "../paths.js";
import { formatEntryLine } from "../render.js";
const FILE_PATTERNS = [
    "memory.md",
    "MEMORY.md",
    "durable-memory.md",
    "profile.md",
    "**/memory.md",
    "**/durable-memory.md",
    "**/profile.md",
    "memory/**/*.md",
    "**/memory/**/*.md",
];
const SECTION_TITLES = {
    profile: "user_profile",
    behavior: "behavior",
    world: "world",
    workstream: "workstream",
    note: "note",
};
export const grokBotAdapter = {
    name: "grok-bot",
    displayName: "Grok Bot / BOS",
    description: "Grok Bot and BOS durable memory with user_profile, behavior, world, workstream, learned dates, and entity headers.",
    filePatterns: FILE_PATTERNS,
    detect(context) {
        const files = context.files.filter((file) => isGrokCandidate(file) || isDirectReadmeTarget(context, file));
        const matched = files.filter((file) => looksLikeGrokMemory(file.content));
        if (matched.length === 0)
            return undefined;
        return {
            adapter: "grok-bot",
            confidence: 0.94,
            files: matched.map((file) => file.relativePath),
            reason: "Found Grok Bot / BOS durable memory sections or (learned YYYY-MM-DD) facts.",
        };
    },
    parse(context) {
        const files = context.files.filter((file) => isGrokCandidate(file) && looksLikeGrokMemory(file.content));
        const fallback = context.files.filter(isGrokCandidate);
        const directReadme = context.files.filter((file) => isDirectReadmeTarget(context, file));
        const chosen = files.length > 0
            ? files
            : fallback.length > 0
                ? fallback
                : directReadme;
        if (chosen.length === 0) {
            throw new Error("No Grok Bot / BOS memory files found.");
        }
        const entries = [];
        for (const file of chosen) {
            entries.push(...parseMarkdownFile({
                file,
                adapter: "grok-bot",
                fallbackCategory: "note",
            }));
        }
        return documentFromEntries(entries);
    },
    render(document) {
        const lines = [
            "# Durable memory",
            "",
            "Grok Bot / BOS memory converted by memory-bridge.",
            "",
        ];
        for (const category of [
            "profile",
            "behavior",
            "world",
            "workstream",
            "note",
        ]) {
            const entries = document.entries.filter((entry) => entry.category === category);
            lines.push(`## ${SECTION_TITLES[category]}`, "");
            if (entries.length === 0) {
                lines.push("- (none)", "");
                continue;
            }
            let currentEntity = "";
            for (const entry of entries) {
                const entityLabel = entry.entity
                    ? `${entry.entity.kind}: ${entry.entity.name}`
                    : "";
                if (entityLabel && entityLabel !== currentEntity) {
                    if (currentEntity !== "")
                        lines.push("");
                    lines.push(`### ${entityLabel}`, "");
                    currentEntity = entityLabel;
                }
                if (!entityLabel && currentEntity !== "") {
                    currentEntity = "";
                }
                lines.push(formatEntryLine(entry));
            }
            lines.push("");
        }
        return {
            files: [
                {
                    relativePath: "memory.md",
                    content: `${lines.join("\n")}\n`,
                },
            ],
        };
    },
};
function isGrokCandidate(file) {
    const relative = normalizeRelative(file.relativePath).toLowerCase();
    const base = basenamePosix(relative);
    if (isGenericReadme(relative))
        return false;
    if (base === "memory.md" ||
        base === "durable-memory.md" ||
        base === "profile.md") {
        return true;
    }
    if (relative.includes("/memory/") || relative.startsWith("memory/")) {
        return relative.endsWith(".md");
    }
    return looksLikeGrokMemory(file.content);
}
function isDirectReadmeTarget(context, file) {
    return isGenericReadme(file.relativePath) && isDirectFileTarget(context, file);
}
function looksLikeGrokMemory(content) {
    const hasGrokSection = /^##\s+(user_profile|workstream)\b/im.test(content);
    const hasLearned = /\(learned\s+\d{4}-\d{2}-\d{2}\)/i.test(content);
    if (hasGrokSection)
        return true;
    return hasLearned && /grok bot|bos|durable memory/i.test(content);
}
//# sourceMappingURL=grok-bot.js.map