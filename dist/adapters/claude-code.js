import { createEntry } from "../normalize.js";
import { parseMarkdownFile, documentFromEntries } from "../parse-helpers.js";
import { basenamePosix, isGenericReadme, matchesAnyPattern, normalizeRelative, slugify, } from "../paths.js";
import { formatEntryLine } from "../render.js";
import { splitFrontmatter, yamlStringList } from "../yaml.js";
const FILE_PATTERNS = [
    "CLAUDE.md",
    "CLAUDE.local.md",
    "**/CLAUDE.md",
    "**/CLAUDE.local.md",
    ".claude/CLAUDE.md",
    ".claude/rules/**/*.md",
    "**/.claude/rules/**/*.md",
    "MEMORY.md",
    "**/MEMORY.md",
    "memory/**/*.md",
    "**/memory/**/*.md",
    ".claude/memory/**/*.md",
    "**/.claude/**/memory/**/*.md",
];
export const claudeCodeAdapter = {
    name: "claude-code",
    displayName: "Claude Code",
    description: "Claude Code CLAUDE.md instructions plus MEMORY.md / topic memory files.",
    filePatterns: FILE_PATTERNS,
    detect(context) {
        const files = context.files.filter(isClaudeFile);
        if (files.length === 0)
            return undefined;
        const hasClaudeMd = files.some((file) => /^claude(\.local)?\.md$/i.test(basenamePosix(file.relativePath)));
        const hasRules = files.some((file) => normalizeRelative(file.relativePath).toLowerCase().includes(".claude/rules/"));
        const hasMemory = files.some((file) => isMemoryPath(file.relativePath));
        let confidence = 0.55;
        if (hasClaudeMd)
            confidence = 0.95;
        else if (hasRules)
            confidence = 0.9;
        else if (hasMemory && looksLikeClaudeMemory(files))
            confidence = 0.8;
        else if (hasMemory)
            confidence = 0.45;
        return {
            adapter: "claude-code",
            confidence,
            files: files.map((file) => file.relativePath),
            reason: hasClaudeMd
                ? "Found CLAUDE.md instructions."
                : hasRules
                    ? "Found .claude/rules markdown."
                    : "Found Claude-style MEMORY.md or topic memory files.",
        };
    },
    parse(context) {
        const files = context.files.filter(isClaudeFile);
        if (files.length === 0) {
            throw new Error("No Claude Code memory files found.");
        }
        const hasTopicFiles = files.some((file) => isTopicMemoryFile(file.relativePath));
        const entries = [];
        for (const file of files) {
            entries.push(...parseClaudeFile(file, hasTopicFiles));
        }
        return documentFromEntries(entries);
    },
    render(document) {
        const profile = document.entries.filter((entry) => entry.category === "profile");
        const behavior = document.entries.filter((entry) => entry.category === "behavior");
        const memories = document.entries.filter((entry) => entry.category === "world" ||
            entry.category === "workstream" ||
            entry.category === "note");
        const files = [
            {
                relativePath: "CLAUDE.md",
                content: renderClaudeMd(profile, behavior),
            },
            {
                relativePath: "MEMORY.md",
                content: renderMemoryIndex(memories),
            },
        ];
        for (const entry of memories) {
            files.push({
                relativePath: `memory/${topicFileName(entry)}`,
                content: renderTopicFile(entry),
            });
        }
        return { files };
    },
};
function isClaudeFile(file) {
    const relative = normalizeRelative(file.relativePath);
    const base = basenamePosix(relative).toLowerCase();
    if (base === "claude.md" || base === "claude.local.md")
        return true;
    if (relative.toLowerCase().includes(".claude/rules/") && base.endsWith(".md")) {
        return true;
    }
    if (isMemoryPath(relative))
        return true;
    return matchesAnyPattern(relative, FILE_PATTERNS) && isMemoryPath(relative);
}
function isMemoryPath(relativePath) {
    const relative = normalizeRelative(relativePath).toLowerCase();
    const base = basenamePosix(relative);
    if (base === "memory.md")
        return true;
    if (isGenericReadme(relative))
        return false;
    if (relative.includes("/memory/") || relative.startsWith("memory/")) {
        return relative.endsWith(".md");
    }
    return false;
}
function isTopicMemoryFile(relativePath) {
    const relative = normalizeRelative(relativePath).toLowerCase();
    const base = basenamePosix(relative);
    if (base === "memory.md")
        return false;
    return ((relative.includes("/memory/") || relative.startsWith("memory/")) &&
        relative.endsWith(".md"));
}
function looksLikeClaudeMemory(files) {
    return files.some((file) => {
        const { data, body } = splitFrontmatter(file.content);
        if (data.modified || data.name)
            return true;
        return /\[[^\]]+\]\([^)]+\.md\)/.test(body);
    });
}
function parseClaudeFile(file, hasTopicFiles) {
    const relative = normalizeRelative(file.relativePath);
    const base = basenamePosix(relative).toLowerCase();
    const { data } = splitFrontmatter(file.content);
    const extraTags = yamlStringList(data, "paths").map((item) => `path:${item}`);
    if (base === "claude.md" || base === "claude.local.md") {
        return parseMarkdownFile({
            file,
            adapter: "claude-code",
            fallbackCategory: "behavior",
            extraTags,
        });
    }
    if (relative.toLowerCase().includes(".claude/rules/")) {
        return parseMarkdownFile({
            file,
            adapter: "claude-code",
            fallbackCategory: "behavior",
            extraTags,
            sourceSection: base.replace(/\.md$/, ""),
        });
    }
    if (base === "memory.md") {
        if (hasTopicFiles)
            return [];
        return parseMemoryIndex(file);
    }
    return parseMarkdownFile({
        file,
        adapter: "claude-code",
        fallbackCategory: categoryFromTopicName(base),
        extraTags,
        sourceSection: base.replace(/\.md$/, ""),
    });
}
function parseMemoryIndex(file) {
    const entries = parseMarkdownFile({
        file,
        adapter: "claude-code",
        fallbackCategory: "note",
    });
    return entries.flatMap((entry) => {
        const link = entry.content.match(/^\[([^\]]+)\]\(([^)]+)\)\s*(?:[—:-]\s*)?(.*)$/);
        if (!link)
            return [entry];
        const title = link[1]?.trim() ?? "";
        const rest = (link[3] ?? "").trim();
        const content = rest === "" ? title : `${title}: ${rest}`;
        return [
            createEntry({
                category: entry.category,
                content,
                learnedAt: entry.learnedAt,
                source: entry.source,
                tags: [...(entry.tags ?? []), `topic:${link[2]}`],
                entity: entry.entity,
            }),
        ];
    });
}
function categoryFromTopicName(filename) {
    const name = filename.replace(/\.md$/, "");
    if (/(user|profile|role|preference)/.test(name))
        return "profile";
    if (/(rule|behavior|feedback|style|convention)/.test(name))
        return "behavior";
    if (/(project|world|team|people)/.test(name))
        return "world";
    if (/(work|status|todo|stream)/.test(name))
        return "workstream";
    return "note";
}
function renderClaudeMd(profile, behavior) {
    const lines = [
        "# CLAUDE.md",
        "",
        "Project instructions converted by memory-bridge.",
        "",
    ];
    if (profile.length > 0) {
        lines.push("## Profile", "");
        for (const entry of profile) {
            lines.push(formatEntryLine(entry, { entityPrefix: true }));
        }
        lines.push("");
    }
    lines.push("## Behavior", "");
    if (behavior.length === 0) {
        lines.push("- Follow existing project conventions.", "");
    }
    else {
        for (const entry of behavior) {
            lines.push(formatEntryLine(entry, { entityPrefix: true }));
        }
        lines.push("");
    }
    return lines.join("\n");
}
function renderMemoryIndex(memories) {
    const lines = [
        "# Memory",
        "",
        "Index of durable memories converted by memory-bridge.",
        "",
    ];
    if (memories.length === 0) {
        lines.push("- No world, workstream, or note memories.", "");
        return lines.join("\n");
    }
    for (const entry of memories) {
        const file = topicFileName(entry);
        const label = entry.entity
            ? `${entry.entity.kind} ${entry.entity.name}`
            : entry.category;
        lines.push(`- [${label}](memory/${file})`);
    }
    lines.push("");
    return lines.join("\n");
}
function renderTopicFile(entry) {
    const lines = [
        "---",
        `name: ${topicStem(entry)}`,
        `description: ${JSON.stringify(entry.content.slice(0, 120))}`,
    ];
    if (entry.learnedAt) {
        lines.push(`modified: ${entry.learnedAt}T00:00:00.000Z`);
    }
    lines.push("---", "", `# ${entry.entity ? `${entry.entity.kind}: ${entry.entity.name}` : titleCase(entry.category)}`, "", `${formatEntryLine(entry).replace(/^- /, "")}`, "");
    return lines.join("\n");
}
function topicFileName(entry) {
    return `${topicStem(entry)}.md`;
}
function topicStem(entry) {
    const entity = entry.entity ? `${entry.entity.kind}-${entry.entity.name}` : "";
    return slugify(`${entry.category}-${entity}-${entry.content.slice(0, 40)}-${entry.id.slice(-6)}`);
}
function titleCase(value) {
    return value.slice(0, 1).toUpperCase() + value.slice(1);
}
//# sourceMappingURL=claude-code.js.map