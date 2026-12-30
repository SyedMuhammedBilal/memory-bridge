import { parseMarkdownFile, documentFromEntries } from "../parse-helpers.js";
import { basenamePosix, normalizeRelative, slugify, } from "../paths.js";
import { formatEntryLine } from "../render.js";
import { splitFrontmatter, yamlString, yamlStringList, } from "../yaml.js";
const FILE_PATTERNS = [
    ".windsurfrules",
    "**/.windsurfrules",
    ".windsurf/rules/**/*.md",
    "**/.windsurf/rules/**/*.md",
];
const CATEGORY_HEADINGS = {
    profile: "Profile",
    behavior: "Behavior",
    world: "World",
    workstream: "Workstream",
    note: "Notes",
};
export const windsurfAdapter = {
    name: "windsurf",
    displayName: "Windsurf",
    description: "Windsurf .windsurfrules and .windsurf/rules/*.md files with trigger, description, and globs frontmatter.",
    filePatterns: FILE_PATTERNS,
    detect(context) {
        const files = context.files.filter(isWindsurfFile);
        if (files.length === 0)
            return undefined;
        const hasRoot = files.some((file) => isRootRulesFile(file.relativePath));
        const hasScoped = files.some((file) => isScopedRulesFile(file.relativePath));
        return {
            adapter: "windsurf",
            confidence: hasRoot ? 0.97 : 0.95,
            files: files.map((file) => file.relativePath),
            reason: hasRoot
                ? hasScoped
                    ? "Found Windsurf .windsurfrules and .windsurf/rules markdown."
                    : "Found Windsurf .windsurfrules."
                : "Found Windsurf .windsurf/rules markdown.",
        };
    },
    parse(context) {
        const files = context.files.filter(isWindsurfFile);
        if (files.length === 0) {
            throw new Error("No Windsurf rule files found.");
        }
        const entries = [];
        for (const file of files) {
            entries.push(...parseWindsurfFile(file));
        }
        return documentFromEntries(entries);
    },
    render(document) {
        const files = [];
        const always = document.entries.filter((entry) => isAlwaysOn(entry));
        const scoped = document.entries.filter((entry) => !isAlwaysOn(entry));
        files.push({
            relativePath: ".windsurfrules",
            content: renderRootRules(always),
        });
        const groups = groupScoped(scoped);
        for (const group of groups) {
            files.push({
                relativePath: `.windsurf/rules/${group.slug}.md`,
                content: renderScopedFile(group),
            });
        }
        return { files };
    },
};
function isWindsurfFile(file) {
    return (isRootRulesFile(file.relativePath) || isScopedRulesFile(file.relativePath));
}
function isRootRulesFile(relativePath) {
    const relative = normalizeRelative(relativePath).toLowerCase();
    const base = basenamePosix(relative);
    return base === ".windsurfrules" || base === "windsurfrules";
}
function isScopedRulesFile(relativePath) {
    const relative = normalizeRelative(relativePath).toLowerCase();
    if (!relative.endsWith(".md"))
        return false;
    return (relative.startsWith(".windsurf/rules/") ||
        relative.includes("/.windsurf/rules/"));
}
function parseWindsurfFile(file) {
    if (isRootRulesFile(file.relativePath)) {
        return parseMarkdownFile({
            file,
            adapter: "windsurf",
            fallbackCategory: "behavior",
            extraTags: ["windsurf:always", "windsurf:legacy"],
            sourceSection: ".windsurfrules",
        });
    }
    const { data } = splitFrontmatter(file.content);
    const tags = windsurfTags(data);
    const description = yamlString(data, "description");
    return parseMarkdownFile({
        file,
        adapter: "windsurf",
        fallbackCategory: categoryFromRule(file.relativePath, description, tags),
        extraTags: tags,
        sourceSection: description ?? basenamePosix(file.relativePath),
    });
}
function windsurfTags(data) {
    const tags = [];
    const description = yamlString(data, "description");
    if (description)
        tags.push(`windsurf:description:${description}`);
    const trigger = yamlString(data, "trigger");
    if (trigger)
        tags.push(`windsurf:trigger:${trigger}`);
    if (trigger === "always_on")
        tags.push("windsurf:always");
    for (const glob of yamlStringList(data, "globs")) {
        tags.push(`windsurf:glob:${glob}`);
    }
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
function isAlwaysOn(entry) {
    if (hasTag(entry, "windsurf:always") || hasTag(entry, "windsurf:legacy")) {
        return true;
    }
    if (globTags(entry).length > 0)
        return false;
    const trigger = triggerTag(entry);
    if (trigger && trigger !== "always_on")
        return false;
    return entry.category === "profile" || entry.category === "behavior";
}
function globTags(entry) {
    return (entry.tags ?? [])
        .filter((tag) => tag.startsWith("windsurf:glob:"))
        .map((tag) => tag.slice("windsurf:glob:".length));
}
function descriptionTag(entry) {
    const tag = (entry.tags ?? []).find((item) => item.startsWith("windsurf:description:"));
    return tag?.slice("windsurf:description:".length);
}
function triggerTag(entry) {
    const tag = (entry.tags ?? []).find((item) => item.startsWith("windsurf:trigger:"));
    return tag?.slice("windsurf:trigger:".length);
}
function groupScoped(entries) {
    const groups = new Map();
    for (const entry of entries) {
        const globs = globTags(entry);
        const description = descriptionTag(entry) ??
            `${titleCase(entry.category)} memories converted by memory-bridge`;
        const trigger = triggerTag(entry) ?? (globs.length > 0 ? "glob" : "model_decision");
        const key = `${entry.category}|${trigger}|${globs.join(",")}|${description}`;
        const existing = groups.get(key);
        if (existing) {
            existing.entries.push(entry);
            continue;
        }
        groups.set(key, {
            slug: slugify(`${entry.category}-${globs[0] ?? description}`),
            description,
            trigger,
            globs,
            entries: [entry],
        });
    }
    return [...groups.values()];
}
function renderRootRules(entries) {
    const lines = [
        "# Windsurf rules",
        "",
        "Windsurf rules converted by memory-bridge.",
        "",
    ];
    if (entries.length === 0) {
        lines.push("- Follow existing project conventions.", "");
        return `${lines.join("\n")}\n`;
    }
    writeCategorized(lines, entries);
    return `${lines.join("\n")}\n`;
}
function renderScopedFile(group) {
    const lines = [
        "---",
        `trigger: ${group.trigger}`,
        `description: ${JSON.stringify(group.description)}`,
    ];
    if (group.globs.length > 0) {
        lines.push(`globs: ${group.globs.map(formatGlob).join(", ")}`);
    }
    lines.push("---", "");
    writeEntries(lines, group.entries);
    lines.push("");
    return `${lines.join("\n")}\n`;
}
function formatGlob(value) {
    if (/[:#{}[\],&*?]|^\s|\s$/.test(value) || value.includes(",")) {
        return JSON.stringify(value);
    }
    return value;
}
function writeCategorized(lines, entries) {
    const categories = uniqueCategories(entries);
    for (const category of categories) {
        const bucket = entries.filter((entry) => entry.category === category);
        if (bucket.length === 0)
            continue;
        lines.push(`## ${CATEGORY_HEADINGS[category]}`, "");
        writeEntries(lines, bucket);
        lines.push("");
    }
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
function titleCase(value) {
    return value.slice(0, 1).toUpperCase() + value.slice(1);
}
//# sourceMappingURL=windsurf.js.map