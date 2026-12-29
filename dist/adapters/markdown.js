import { formatLearnedPrefix } from "../markdown.js";
import { parseMarkdownFile, documentFromEntries } from "../parse-helpers.js";
import { basenamePosix, normalizeRelative } from "../paths.js";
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
        const files = context.files.filter(isMarkdownMemoryFile);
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
        const entries = [];
        for (const file of chosen) {
            entries.push(...parseMarkdownFile({
                file,
                adapter: "markdown",
                fallbackCategory: "note",
            }));
        }
        return documentFromEntries(entries);
    },
    render(document) {
        const files = [
            {
                relativePath: "MEMORY.md",
                content: renderMemory(document.entries),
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
    if (relative.startsWith("memory/") ||
        relative.startsWith("memories/") ||
        relative.includes("/memory/") ||
        relative.includes("/memories/")) {
        return relative.endsWith(".md");
    }
    return false;
}
function renderMemory(entries) {
    const lines = [
        "# Memory",
        "",
        "Portable markdown memory converted by memory-bridge.",
        "",
    ];
    for (const category of [
        "profile",
        "behavior",
        "world",
        "workstream",
        "note",
    ]) {
        const group = entries.filter((entry) => entry.category === category);
        if (group.length === 0)
            continue;
        lines.push(`## ${SECTION_TITLES[category]}`, "");
        let currentEntity = "";
        for (const entry of group) {
            const entityLabel = entry.entity
                ? `${entry.entity.kind}: ${entry.entity.name}`
                : "";
            if (entityLabel && entityLabel !== currentEntity) {
                if (currentEntity !== "")
                    lines.push("");
                lines.push(`### ${entityLabel}`, "");
                currentEntity = entityLabel;
            }
            if (!entityLabel)
                currentEntity = "";
            lines.push(`- ${formatLearnedPrefix(entry.learnedAt)}${entry.content}`);
        }
        lines.push("");
    }
    return `${lines.join("\n")}\n`;
}
function renderCategoryFile(category, entries) {
    const lines = [`# ${SECTION_TITLES[category]}`, ""];
    for (const entry of entries) {
        const entity = entry.entity
            ? `[${entry.entity.kind}: ${entry.entity.name}] `
            : "";
        lines.push(`- ${formatLearnedPrefix(entry.learnedAt)}${entity}${entry.content}`);
    }
    lines.push("");
    return lines.join("\n");
}
//# sourceMappingURL=markdown.js.map