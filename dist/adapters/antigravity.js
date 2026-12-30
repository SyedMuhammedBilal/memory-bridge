import { parseMarkdownFile, documentFromEntries } from "../parse-helpers.js";
import { basenamePosix, normalizeRelative, slugify, } from "../paths.js";
import { formatEntryLine } from "../render.js";
import { splitFrontmatter, yamlString, yamlStringList, } from "../yaml.js";
const FILE_PATTERNS = [
    "GEMINI.md",
    "**/GEMINI.md",
    ".agents/GEMINI.md",
    "**/.agents/GEMINI.md",
    ".agents/AGENTS.md",
    "**/.agents/AGENTS.md",
    ".agents/rules/*.md",
    "**/.agents/rules/*.md",
    ".agent/rules/*.md",
    "**/.agent/rules/*.md",
];
const CATEGORY_HEADINGS = {
    profile: "Profile",
    behavior: "Behavior",
    world: "World",
    workstream: "Workstream",
    note: "Notes",
};
const VALID_TRIGGERS = new Set([
    "always_on",
    "model_decision",
    "glob",
    "manual",
]);
export const antigravityAdapter = {
    name: "antigravity",
    displayName: "Antigravity",
    description: "Google Antigravity rules (.agents/rules/*.md with trigger frontmatter), GEMINI.md, .agents/GEMINI.md, .agents/AGENTS.md, and legacy .agent/rules/*.md.",
    filePatterns: FILE_PATTERNS,
    detect(context) {
        const files = context.files.filter(isAntigravityFile);
        if (files.length === 0)
            return undefined;
        const hasCanonical = files.some((file) => isCanonicalRulesFile(file.relativePath));
        const hasStandalone = files.some((file) => isStandaloneFile(file.relativePath));
        const hasLegacy = files.some((file) => isLegacyRulesFile(file.relativePath));
        let confidence = 0.94;
        if (hasCanonical)
            confidence = 0.97;
        else if (hasStandalone)
            confidence = 0.96;
        return {
            adapter: "antigravity",
            confidence,
            files: files.map((file) => file.relativePath),
            reason: detectReason(hasCanonical, hasStandalone, hasLegacy),
        };
    },
    parse(context) {
        const files = context.files.filter(isAntigravityFile);
        if (files.length === 0) {
            throw new Error("No Antigravity rule files found.");
        }
        const entries = [];
        for (const file of files) {
            entries.push(...parseAntigravityFile(file));
        }
        return documentFromEntries(entries);
    },
    render(document) {
        const files = [];
        const groups = groupEntries(document.entries);
        for (const group of groups) {
            files.push({
                relativePath: `.agents/rules/${group.slug}.md`,
                content: renderRuleFile(group),
            });
        }
        if (files.length === 0) {
            files.push({
                relativePath: ".agents/rules/memory-bridge.md",
                content: renderRuleFile({
                    slug: "memory-bridge",
                    description: "Durable always-on rules converted by memory-bridge",
                    trigger: "always_on",
                    globs: [],
                    entries: [],
                }),
            });
        }
        return { files };
    },
};
function detectReason(hasCanonical, hasStandalone, hasLegacy) {
    if (hasCanonical && hasStandalone) {
        return "Found Antigravity .agents/rules markdown and standalone workspace files.";
    }
    if (hasCanonical) {
        return "Found Antigravity .agents/rules markdown.";
    }
    if (hasStandalone && hasLegacy) {
        return "Found Antigravity standalone workspace files and legacy .agent/rules markdown.";
    }
    if (hasStandalone) {
        return "Found Antigravity GEMINI.md or .agents workspace files.";
    }
    return "Found legacy Antigravity .agent/rules markdown.";
}
function isAntigravityFile(file) {
    return (isCanonicalRulesFile(file.relativePath) ||
        isLegacyRulesFile(file.relativePath) ||
        isStandaloneFile(file.relativePath));
}
function isCanonicalRulesFile(relativePath) {
    return isFlatRulesFile(relativePath, ".agents");
}
function isLegacyRulesFile(relativePath) {
    return isFlatRulesFile(relativePath, ".agent");
}
function isFlatRulesFile(relativePath, folder) {
    const relative = normalizeRelative(relativePath);
    if (!relative.toLowerCase().endsWith(".md"))
        return false;
    const pattern = new RegExp(`(^|/)${escapeRegExp(folder)}/rules/[^/]+\\.md$`, "i");
    return pattern.test(relative);
}
function isStandaloneFile(relativePath) {
    const relative = normalizeRelative(relativePath).toLowerCase();
    const base = basenamePosix(relative);
    if (base === "gemini.md")
        return true;
    return (relative === ".agents/gemini.md" ||
        relative.endsWith("/.agents/gemini.md") ||
        relative === ".agents/agents.md" ||
        relative.endsWith("/.agents/agents.md"));
}
function parseAntigravityFile(file) {
    if (isStandaloneFile(file.relativePath)) {
        const { data } = splitFrontmatter(file.content);
        const tags = ["antigravity:always", "antigravity:standalone"];
        const description = yamlString(data, "description") ?? yamlString(data, "summary");
        if (description)
            tags.push(`antigravity:description:${description}`);
        tags.push("antigravity:trigger:always_on");
        return parseMarkdownFile({
            file,
            adapter: "antigravity",
            fallbackCategory: "behavior",
            extraTags: tags,
            sourceSection: description ?? basenamePosix(file.relativePath),
        });
    }
    const { data } = splitFrontmatter(file.content);
    const tags = antigravityTags(data, isLegacyRulesFile(file.relativePath));
    const description = yamlString(data, "description");
    return parseMarkdownFile({
        file,
        adapter: "antigravity",
        fallbackCategory: categoryFromRule(file.relativePath, description, tags),
        extraTags: tags,
        sourceSection: description ?? basenamePosix(file.relativePath),
    });
}
function antigravityTags(data, legacy) {
    const tags = [];
    if (legacy)
        tags.push("antigravity:legacy");
    const description = yamlString(data, "description");
    if (description)
        tags.push(`antigravity:description:${description}`);
    const globs = [
        ...yamlStringList(data, "globs"),
        ...yamlStringList(data, "glob"),
    ];
    const uniqueGlobs = [...new Set(globs)];
    const trigger = normalizeTrigger(yamlString(data, "trigger"), uniqueGlobs.length > 0);
    tags.push(`antigravity:trigger:${trigger}`);
    if (trigger === "always_on")
        tags.push("antigravity:always");
    for (const glob of uniqueGlobs) {
        tags.push(`antigravity:glob:${glob}`);
    }
    return tags;
}
function normalizeTrigger(value, hasGlobs) {
    if (!value)
        return hasGlobs ? "glob" : "always_on";
    const snake = value
        .trim()
        .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
        .replace(/-/g, "_")
        .toLowerCase();
    if (VALID_TRIGGERS.has(snake))
        return snake;
    if (snake === "alwayson")
        return "always_on";
    if (snake === "modeldecision")
        return "model_decision";
    return hasGlobs ? "glob" : "always_on";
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
function globTags(entry) {
    return (entry.tags ?? [])
        .filter((tag) => tag.startsWith("antigravity:glob:"))
        .map((tag) => tag.slice("antigravity:glob:".length));
}
function descriptionTag(entry) {
    const tag = (entry.tags ?? []).find((item) => item.startsWith("antigravity:description:"));
    return tag?.slice("antigravity:description:".length);
}
function triggerTag(entry) {
    const tag = (entry.tags ?? []).find((item) => item.startsWith("antigravity:trigger:"));
    return tag?.slice("antigravity:trigger:".length);
}
function resolveTrigger(entry) {
    const globs = globTags(entry);
    if (globs.length > 0)
        return "glob";
    const trigger = triggerTag(entry);
    if (trigger && VALID_TRIGGERS.has(trigger) && trigger !== "glob") {
        return trigger;
    }
    if (hasTag(entry, "antigravity:always") || hasTag(entry, "antigravity:standalone")) {
        return "always_on";
    }
    return "always_on";
}
function groupEntries(entries) {
    const groups = new Map();
    const usedSlugs = new Set();
    for (const entry of entries) {
        const globs = globTags(entry);
        const trigger = resolveTrigger(entry);
        const description = descriptionTag(entry) ??
            `${titleCase(entry.category)} memories converted by memory-bridge`;
        const key = `${entry.category}|${trigger}|${globs.join(",")}|${description}`;
        const existing = groups.get(key);
        if (existing) {
            existing.entries.push(entry);
            continue;
        }
        const slug = uniqueSlug(slugify(`${entry.category}-${globs[0] ?? description}`), usedSlugs);
        groups.set(key, {
            slug,
            description,
            trigger,
            globs,
            entries: [entry],
        });
    }
    return [...groups.values()];
}
function uniqueSlug(base, used) {
    let slug = base;
    let index = 2;
    while (used.has(slug)) {
        slug = `${base}-${index}`;
        index += 1;
    }
    used.add(slug);
    return slug;
}
function renderRuleFile(group) {
    const trigger = VALID_TRIGGERS.has(group.trigger) ? group.trigger : "always_on";
    const lines = ["---", `trigger: ${trigger}`];
    if (group.description) {
        lines.push(`description: ${JSON.stringify(group.description)}`);
    }
    if (trigger === "glob" || group.globs.length > 0) {
        const globs = group.globs.length > 0 ? group.globs : ["**"];
        lines.push(`globs: ${formatGlobs(globs)}`);
    }
    lines.push("---", "");
    if (group.entries.length === 0) {
        lines.push("- No converted entries in this rule.", "");
        return `${lines.join("\n")}\n`;
    }
    const categories = uniqueCategories(group.entries);
    if (categories.length > 1) {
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
    if (categories[0] && categories[0] !== "behavior") {
        lines.push(`## ${CATEGORY_HEADINGS[categories[0]]}`, "");
    }
    writeEntries(lines, group.entries);
    lines.push("");
    return `${lines.join("\n")}\n`;
}
function formatGlobs(globs) {
    const joined = globs.join(", ");
    if (globs.some((glob) => glob.startsWith("*")) ||
        /[:#{}[\],&*?]|^\s|\s$/.test(joined)) {
        return JSON.stringify(joined);
    }
    return joined;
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
function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
//# sourceMappingURL=antigravity.js.map