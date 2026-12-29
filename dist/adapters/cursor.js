import { parseMarkdownFile, documentFromEntries } from "../parse-helpers.js";
import { basenamePosix, matchesAnyPattern, normalizeRelative, slugify, } from "../paths.js";
import { formatEntryLine } from "../render.js";
import { splitFrontmatter, yamlBoolean, yamlString, yamlStringList, } from "../yaml.js";
const FILE_PATTERNS = [
    ".cursorrules",
    "**/.cursorrules",
    ".cursor/rules/**/*.mdc",
    "**/.cursor/rules/**/*.mdc",
    "*.mdc",
    "**/*.mdc",
];
const CATEGORY_HEADINGS = {
    profile: "Profile",
    behavior: "Behavior",
    world: "World",
    workstream: "Workstream",
    note: "Notes",
};
export const cursorAdapter = {
    name: "cursor",
    displayName: "Cursor",
    description: "Cursor project rules (.cursor/rules/*.mdc) and legacy .cursorrules.",
    filePatterns: FILE_PATTERNS,
    detect(context) {
        const files = context.files.filter(isCursorFile);
        if (files.length === 0)
            return undefined;
        const hasMdc = files.some((file) => file.relativePath.toLowerCase().endsWith(".mdc"));
        return {
            adapter: "cursor",
            confidence: hasMdc ? 0.97 : 0.9,
            files: files.map((file) => file.relativePath),
            reason: hasMdc
                ? "Found Cursor .mdc rule files."
                : "Found legacy .cursorrules.",
        };
    },
    parse(context) {
        const files = context.files.filter(isCursorFile);
        if (files.length === 0) {
            throw new Error("No Cursor rule files found.");
        }
        const entries = [];
        for (const file of files) {
            entries.push(...parseCursorFile(file));
        }
        return documentFromEntries(entries);
    },
    render(document) {
        const files = [];
        const always = document.entries.filter((entry) => isAlwaysApply(entry));
        const scoped = document.entries.filter((entry) => !isAlwaysApply(entry));
        if (always.length > 0) {
            files.push({
                relativePath: ".cursor/rules/memory-bridge.mdc",
                content: renderRuleFile({
                    description: "Durable always-apply rules converted by memory-bridge",
                    alwaysApply: true,
                    entries: always,
                }),
            });
        }
        const groups = groupScoped(scoped);
        for (const group of groups) {
            files.push({
                relativePath: `.cursor/rules/${group.slug}.mdc`,
                content: renderRuleFile(group),
            });
        }
        if (files.length === 0) {
            files.push({
                relativePath: ".cursor/rules/memory-bridge.mdc",
                content: renderRuleFile({
                    description: "Durable always-apply rules converted by memory-bridge",
                    alwaysApply: true,
                    entries: [],
                }),
            });
        }
        return { files };
    },
};
function isCursorFile(file) {
    const relative = normalizeRelative(file.relativePath);
    const base = basenamePosix(relative).toLowerCase();
    if (base === ".cursorrules" || base === "cursorrules")
        return true;
    if (base.endsWith(".mdc"))
        return true;
    return matchesAnyPattern(relative, FILE_PATTERNS);
}
function parseCursorFile(file) {
    const base = basenamePosix(file.relativePath).toLowerCase();
    if (base === ".cursorrules" || base === "cursorrules") {
        return parseMarkdownFile({
            file,
            adapter: "cursor",
            fallbackCategory: "behavior",
            extraTags: ["cursor:alwaysApply", "cursor:legacy"],
            sourceSection: ".cursorrules",
        });
    }
    const { data } = splitFrontmatter(file.content);
    const tags = cursorTags(data);
    const description = yamlString(data, "description");
    return parseMarkdownFile({
        file,
        adapter: "cursor",
        fallbackCategory: categoryFromRule(file.relativePath, description, tags),
        extraTags: tags,
        sourceSection: description ?? basenamePosix(file.relativePath),
    });
}
function cursorTags(data) {
    const tags = [];
    const description = yamlString(data, "description");
    if (description)
        tags.push(`cursor:description:${description}`);
    const alwaysApply = yamlBoolean(data, "alwaysApply");
    if (alwaysApply === true)
        tags.push("cursor:alwaysApply");
    if (alwaysApply === false)
        tags.push("cursor:alwaysApply:false");
    for (const glob of yamlStringList(data, "globs")) {
        tags.push(`cursor:glob:${glob}`);
    }
    const modified = yamlString(data, "modified") ?? yamlString(data, "date");
    if (modified)
        tags.push(`cursor:modified:${modified}`);
    return tags;
}
function categoryFromRule(relativePath, description, tags) {
    const fileHint = relativePath.toLowerCase();
    if (/(^|[/_-])profile([/_-]|$)/.test(fileHint))
        return "profile";
    if (/(^|[/_-])(world|project|people)([/_-]|$)/.test(fileHint))
        return "world";
    if (/(^|[/_-])(workstream|status|todo)([/_-]|$)/.test(fileHint)) {
        return "workstream";
    }
    if (/(^|[/_-])(note|notes)([/_-]|$)/.test(fileHint))
        return "note";
    const generated = /converted by memory-bridge/i.test(description ?? "");
    if (!generated) {
        const haystack = `${description ?? ""} ${tags.join(" ")}`.toLowerCase();
        if (/(^|[^a-z])(profile|preference)([^a-z]|$)/.test(haystack))
            return "profile";
        if (/(^|[^a-z])(world|project|people|context)([^a-z]|$)/.test(haystack)) {
            return "world";
        }
        if (/(^|[^a-z])(workstream|status|todo)([^a-z]|$)/.test(haystack)) {
            return "workstream";
        }
        if (/(^|[^a-z])(note|memory)([^a-z]|$)/.test(haystack))
            return "note";
    }
    return "behavior";
}
function hasTag(entry, tag) {
    return (entry.tags ?? []).includes(tag);
}
function isAlwaysApply(entry) {
    if (hasTag(entry, "cursor:alwaysApply") || hasTag(entry, "cursor:legacy")) {
        return true;
    }
    if (hasTag(entry, "cursor:alwaysApply:false")) {
        return false;
    }
    if (globTags(entry).length > 0) {
        return false;
    }
    return entry.category === "profile" || entry.category === "behavior";
}
function globTags(entry) {
    return (entry.tags ?? [])
        .filter((tag) => tag.startsWith("cursor:glob:"))
        .map((tag) => tag.slice("cursor:glob:".length));
}
function descriptionTag(entry) {
    const tag = (entry.tags ?? []).find((item) => item.startsWith("cursor:description:"));
    return tag?.slice("cursor:description:".length);
}
function groupScoped(entries) {
    const groups = new Map();
    for (const entry of entries) {
        const globs = globTags(entry);
        const description = descriptionTag(entry) ??
            `${titleCase(entry.category)} memories converted by memory-bridge`;
        const key = `${entry.category}|${globs.join(",")}|${description}`;
        const existing = groups.get(key);
        if (existing) {
            existing.entries.push(entry);
            continue;
        }
        const group = {
            slug: slugify(`${entry.category}-${globs[0] ?? description}`),
            description,
            alwaysApply: false,
            entries: [entry],
        };
        if (globs.length > 0)
            group.globs = globs;
        groups.set(key, group);
    }
    return [...groups.values()];
}
function renderRuleFile(group) {
    const lines = [
        "---",
        `description: ${JSON.stringify(group.description)}`,
    ];
    if (group.globs && group.globs.length > 0) {
        lines.push(`globs: ${group.globs.join(", ")}`);
    }
    lines.push(`alwaysApply: ${group.alwaysApply}`);
    const modified = sharedLearnedAt(group.entries);
    if (modified)
        lines.push(`modified: ${modified}`);
    lines.push("---", "");
    if (group.entries.length === 0) {
        lines.push("- No converted entries in this rule.", "");
        return `${lines.join("\n")}\n`;
    }
    const categories = uniqueCategories(group.entries);
    if (categories.length > 1 || group.alwaysApply) {
        for (const category of categories) {
            const bucket = group.entries.filter((entry) => entry.category === category);
            if (bucket.length === 0)
                continue;
            lines.push(`## ${CATEGORY_HEADINGS[category]}`, "");
            writeEntries(lines, bucket);
            lines.push("");
        }
        return `${lines.join("\n")}\n`;
    }
    writeEntries(lines, group.entries);
    lines.push("");
    return `${lines.join("\n")}\n`;
}
function writeEntries(lines, entries) {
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
        if (!entityLabel && currentEntity !== "")
            currentEntity = "";
        lines.push(formatEntryLine(entry, { entityPrefix: true }));
    }
}
function uniqueCategories(entries) {
    const order = [
        "profile",
        "behavior",
        "world",
        "workstream",
        "note",
    ];
    return order.filter((category) => entries.some((entry) => entry.category === category));
}
function sharedLearnedAt(entries) {
    const dates = [
        ...new Set(entries.map((entry) => entry.learnedAt).filter(Boolean)),
    ];
    return dates.length === 1 ? dates[0] : undefined;
}
function titleCase(value) {
    return value.slice(0, 1).toUpperCase() + value.slice(1);
}
//# sourceMappingURL=cursor.js.map