import { isDirectFileTarget } from "../collect.js";
import { parseMarkdownFile, documentFromEntries } from "../parse-helpers.js";
import { basenamePosix, isGenericReadme, normalizeRelative } from "../paths.js";
import { formatEntryLine } from "../render.js";
const FILE_PATTERNS = [
    "MEMORY.md",
    "memory.md",
    "**/MEMORY.md",
    "**/memory.md",
    "memory/**/*.md",
    "memories/**/*.md",
    "**/memory/**/*.md",
    "**/memories/**/*.md",
];
const SECTION_TITLES = {
    profile: "Profile",
    behavior: "Behavior",
    world: "World",
    workstream: "Workstream",
    note: "Notes",
};
export const markdownAdapter = {
    name: "markdown",
    displayName: "Markdown",
    description: "Portable MEMORY.md files and markdown memory folders.",
    filePatterns: FILE_PATTERNS,
    detect(context) {
        const files = context.files.filter((file) => isMarkdownMemoryFile(file) ||
            (isGenericReadme(file.relativePath) && isDirectFileTarget(context, file)));
        if (files.length === 0)
            return undefined;
        const specialized = files.some((file) => /^##\s+(user_profile|behavior|world|workstream)\b/im.test(file.content));
        return {
            adapter: "markdown",
            confidence: specialized ? 0.4 : 0.7,
            files: files.map((file) => file.relativePath),
            reason: "Found portable MEMORY.md or markdown memory files.",
        };
    },
    parse(context) {
        const files = context.files.filter(isMarkdownMemoryFile);
        const chosen = files.length > 0
            ? files
            : context.files.filter((file) => file.relativePath.toLowerCase().endsWith(".md"));
        if (chosen.length === 0) {
            throw new Error("No markdown memory files found.");
        }
        const topicFiles = chosen.filter((file) => isTopicMemoryFile(file.relativePath));
        const parseFiles = topicFiles.length > 0
            ? chosen.filter((file) => isTopicMemoryFile(file.relativePath))
            : chosen;
        const entries = [];
        for (const file of parseFiles) {
            entries.push(...parseMarkdownFile({
                file,
                adapter: "markdown",
                fallbackCategory: categoryFromTopicName(file.relativePath),
            }));
        }
        return documentFromEntries(entries);
    },
    render(document) {
        const files = [
            {
                relativePath: "MEMORY.md",
                content: renderMemoryIndex(document.entries),
            },
        ];
        const byCategory = new Map();
        for (const entry of document.entries) {
            const list = byCategory.get(entry.category) ?? [];
            list.push(entry);
            byCategory.set(entry.category, list);
        }
        for (const [category, entries] of byCategory) {
            files.push({
                relativePath: `memory/${category}.md`,
                content: renderCategoryFile(category, entries),
            });
        }
        return { files };
    },
};
function isMarkdownMemoryFile(file) {
    const relative = normalizeRelative(file.relativePath).toLowerCase();
    const base = basenamePosix(relative);
    if (base === "memory.md")
        return true;
    if (isGenericReadme(relative))
        return false;
    if (relative.startsWith("memory/") ||
        relative.startsWith("memories/") ||
        relative.includes("/memory/") ||
        relative.includes("/memories/")) {
        return relative.endsWith(".md");
    }
    return false;
}
function isTopicMemoryFile(relativePath) {
    const relative = normalizeRelative(relativePath).toLowerCase();
    const base = basenamePosix(relative);
    if (base === "memory.md")
        return false;
    return (relative.startsWith("memory/") ||
        relative.startsWith("memories/") ||
        relative.includes("/memory/") ||
        relative.includes("/memories/"));
}
function categoryFromTopicName(relativePath) {
    const base = basenamePosix(relativePath).toLowerCase().replace(/\.md$/, "");
    if (base === "profile")
        return "profile";
    if (base === "behavior")
        return "behavior";
    if (base === "world")
        return "world";
    if (base === "workstream")
        return "workstream";
    if (base === "note" || base === "notes")
        return "note";
    return "note";
}
function renderMemoryIndex(entries) {
    const lines = [
        "# Memory",
        "",
        "Portable markdown memory converted by memory-bridge.",
        "",
        "See the category files under memory/ for the full entries.",
        "",
    ];
    const categories = ["profile", "behavior", "world", "workstream", "note"].filter((category) => entries.some((entry) => entry.category === category));
    if (categories.length === 0) {
        lines.push("- No memories.", "");
        return `${lines.join("\n")}\n`;
    }
    for (const category of categories) {
        lines.push(`- [${SECTION_TITLES[category]}](memory/${category}.md)`);
    }
    lines.push("");
    return `${lines.join("\n")}\n`;
}
function renderCategoryFile(category, entries) {
    const lines = [`# ${SECTION_TITLES[category]}`, ""];
    let currentEntity = "";
    for (const entry of entries) {
        const entityLabel = entry.entity
            ? `${entry.entity.kind}: ${entry.entity.name}`
            : "";
        if (entityLabel && entityLabel !== currentEntity) {
            if (currentEntity !== "")
                lines.push("");
            lines.push(`## ${entityLabel}`, "");
            currentEntity = entityLabel;
        }
        if (!entityLabel)
            currentEntity = "";
        lines.push(formatEntryLine(entry, { entityPrefix: true }));
    }
    lines.push("");
    return lines.join("\n");
}
//# sourceMappingURL=markdown.js.map