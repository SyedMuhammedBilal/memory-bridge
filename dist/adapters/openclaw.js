import { parseMarkdownFile, documentFromEntries } from "../parse-helpers.js";
import { basenamePosix, normalizeRelative } from "../paths.js";
import { formatEntryLine } from "../render.js";
import { isIsoDate } from "../schema.js";
const FILE_PATTERNS = [
    "USER.md",
    "SOUL.md",
    "MEMORY.md",
    "**/USER.md",
    "**/SOUL.md",
    "**/MEMORY.md",
    "memory/????-??-??.md",
    "**/memory/????-??-??.md",
];
const CATEGORY_HEADINGS = {
    profile: "Profile",
    behavior: "Behavior",
    world: "World",
    workstream: "Workstream",
    note: "Notes",
};
const DATED_LOG = /^(\d{4}-\d{2}-\d{2})\.md$/i;
export const openclawAdapter = {
    name: "openclaw",
    displayName: "OpenClaw",
    description: "OpenClaw workspace memory: USER.md, SOUL.md, MEMORY.md, and dated memory/YYYY-MM-DD.md logs.",
    filePatterns: FILE_PATTERNS,
    detect(context) {
        const files = context.files.filter(isOpenClawFile);
        if (!looksLikeOpenClawLayout(context.files))
            return undefined;
        const hasIdentity = context.files.some((file) => isUserFile(file.relativePath) || isSoulFile(file.relativePath));
        return {
            adapter: "openclaw",
            confidence: hasIdentity ? 0.97 : 0.95,
            files: files.map((file) => file.relativePath),
            reason: hasIdentity
                ? "Found OpenClaw USER.md or SOUL.md workspace memory."
                : "Found OpenClaw MEMORY.md with dated memory/YYYY-MM-DD.md logs.",
        };
    },
    parse(context) {
        if (!looksLikeOpenClawLayout(context.files)) {
            throw new Error("No OpenClaw memory files found.");
        }
        const files = context.files.filter(isOpenClawFile);
        if (files.length === 0) {
            throw new Error("No OpenClaw memory files found.");
        }
        const entries = [];
        for (const file of files) {
            entries.push(...parseOpenClawFile(file));
        }
        return documentFromEntries(entries);
    },
    render(document) {
        const profile = document.entries.filter((entry) => entry.category === "profile");
        const behavior = document.entries.filter((entry) => entry.category === "behavior");
        const durable = document.entries.filter((entry) => (entry.category === "world" ||
            entry.category === "workstream" ||
            entry.category === "note") &&
            !isDailyEntry(entry));
        const daily = document.entries.filter(isDailyEntry);
        const files = [
            {
                relativePath: "USER.md",
                content: renderNamedFile("User", "User profile converted by memory-bridge.", profile, "profile"),
            },
            {
                relativePath: "SOUL.md",
                content: renderNamedFile("Soul", "Agent behavior converted by memory-bridge.", behavior, "behavior"),
            },
            {
                relativePath: "MEMORY.md",
                content: renderMemoryFile(durable),
            },
        ];
        const byDate = groupDaily(daily);
        for (const [date, entries] of byDate) {
            files.push({
                relativePath: `memory/${date}.md`,
                content: renderDailyFile(date, entries),
            });
        }
        return { files };
    },
};
export function looksLikeOpenClawLayout(files) {
    const hasUser = files.some((file) => isUserFile(file.relativePath));
    const hasSoul = files.some((file) => isSoulFile(file.relativePath));
    if (hasUser || hasSoul)
        return true;
    const hasMemory = files.some((file) => isMemoryIndex(file.relativePath));
    const hasDatedLog = files.some((file) => datedLogDate(file.relativePath));
    return hasMemory && hasDatedLog;
}
function isOpenClawFile(file) {
    return (isUserFile(file.relativePath) ||
        isSoulFile(file.relativePath) ||
        isMemoryIndex(file.relativePath) ||
        datedLogDate(file.relativePath) !== undefined);
}
function isUserFile(relativePath) {
    return basenamePosix(relativePath).toLowerCase() === "user.md";
}
function isSoulFile(relativePath) {
    return basenamePosix(relativePath).toLowerCase() === "soul.md";
}
function isMemoryIndex(relativePath) {
    return basenamePosix(relativePath).toLowerCase() === "memory.md";
}
function datedLogDate(relativePath) {
    const relative = normalizeRelative(relativePath).toLowerCase();
    const base = basenamePosix(relative);
    const match = base.match(DATED_LOG);
    if (!match?.[1] || !isIsoDate(match[1]))
        return undefined;
    if (relative.startsWith("memory/") || relative.includes("/memory/")) {
        return match[1];
    }
    return undefined;
}
function parseOpenClawFile(file) {
    if (isUserFile(file.relativePath)) {
        return parseMarkdownFile({
            file,
            adapter: "openclaw",
            fallbackCategory: "profile",
            extraTags: ["openclaw:user"],
            sourceSection: "USER.md",
        });
    }
    if (isSoulFile(file.relativePath)) {
        return parseMarkdownFile({
            file,
            adapter: "openclaw",
            fallbackCategory: "behavior",
            extraTags: ["openclaw:soul"],
            sourceSection: "SOUL.md",
        });
    }
    const daily = datedLogDate(file.relativePath);
    if (daily) {
        const parsed = parseMarkdownFile({
            file,
            adapter: "openclaw",
            fallbackCategory: "note",
            extraTags: ["openclaw:daily", `openclaw:daily:${daily}`],
            sourceSection: daily,
        });
        return parsed.map((entry) => entry.learnedAt ? entry : { ...entry, learnedAt: daily });
    }
    return parseMarkdownFile({
        file,
        adapter: "openclaw",
        fallbackCategory: "note",
        extraTags: ["openclaw:memory"],
        sourceSection: "MEMORY.md",
    });
}
function isDailyEntry(entry) {
    if ((entry.tags ?? []).includes("openclaw:daily"))
        return true;
    const path = entry.source?.path ?? "";
    return datedLogDate(path) !== undefined;
}
function dailyDate(entry) {
    const tagged = (entry.tags ?? []).find((tag) => tag.startsWith("openclaw:daily:"));
    if (tagged)
        return tagged.slice("openclaw:daily:".length);
    if (entry.learnedAt)
        return entry.learnedAt;
    return datedLogDate(entry.source?.path ?? "");
}
function groupDaily(entries) {
    const groups = new Map();
    for (const entry of entries) {
        const date = dailyDate(entry) ?? "undated";
        const list = groups.get(date) ?? [];
        list.push(entry);
        groups.set(date, list);
    }
    return [...groups.entries()].sort(([left], [right]) => left.localeCompare(right));
}
function renderNamedFile(title, generated, entries, category) {
    const lines = [`# ${title}`, "", generated, ""];
    if (entries.length === 0) {
        lines.push("- Follow existing project conventions.", "");
        return `${lines.join("\n")}\n`;
    }
    lines.push(`## ${CATEGORY_HEADINGS[category]}`, "");
    writeEntries(lines, entries);
    lines.push("");
    return `${lines.join("\n")}\n`;
}
function renderMemoryFile(entries) {
    const lines = [
        "# Memory",
        "",
        "Durable notes converted by memory-bridge.",
        "",
    ];
    if (entries.length === 0) {
        lines.push("- No world, workstream, or note memories.", "");
        return `${lines.join("\n")}\n`;
    }
    const categories = ["world", "workstream", "note"];
    for (const category of categories) {
        const bucket = entries.filter((entry) => entry.category === category);
        if (bucket.length === 0)
            continue;
        lines.push(`## ${CATEGORY_HEADINGS[category]}`, "");
        writeEntries(lines, bucket);
        lines.push("");
    }
    return `${lines.join("\n")}\n`;
}
function renderDailyFile(date, entries) {
    const lines = [
        `# ${date}`,
        "",
        "Daily memory converted by memory-bridge.",
        "",
    ];
    writeEntries(lines, entries);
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
//# sourceMappingURL=openclaw.js.map