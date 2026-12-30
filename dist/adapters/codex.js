import { parseMarkdownFile, documentFromEntries } from "../parse-helpers.js";
import { basenamePosix, normalizeRelative } from "../paths.js";
import { formatEntryLine } from "../render.js";
const FILE_PATTERNS = [
    "AGENTS.md",
    "AGENTS.override.md",
    "**/AGENTS.md",
    "**/AGENTS.override.md",
];
const SECTION_TITLES = {
    profile: "Profile",
    behavior: "Behavior",
    world: "World",
    workstream: "Workstream",
    note: "Durable notes",
};
export const codexAdapter = {
    name: "codex",
    displayName: "Codex",
    description: "Codex AGENTS.md sectioned instructions and durable notes. Antigravity .agents/AGENTS.md is handled by the antigravity adapter.",
    filePatterns: FILE_PATTERNS,
    detect(context) {
        const files = context.files.filter(isCodexFile);
        if (files.length === 0)
            return undefined;
        return {
            adapter: "codex",
            confidence: 0.96,
            files: files.map((file) => file.relativePath),
            reason: "Found AGENTS.md instructions.",
        };
    },
    parse(context) {
        const files = context.files.filter(isCodexFile);
        if (files.length === 0) {
            throw new Error("No AGENTS.md files found.");
        }
        const entries = [];
        for (const file of files) {
            entries.push(...parseMarkdownFile({
                file,
                adapter: "codex",
                fallbackCategory: "behavior",
            }));
        }
        return documentFromEntries(entries);
    },
    render(document) {
        const lines = [
            "# AGENTS.md",
            "",
            "Durable instructions and notes converted by memory-bridge.",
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
            if (entries.length === 0)
                continue;
            lines.push(`## ${SECTION_TITLES[category]}`, "");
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
                if (!entityLabel)
                    currentEntity = "";
                lines.push(formatEntryLine(entry));
            }
            lines.push("");
        }
        return {
            files: [
                {
                    relativePath: "AGENTS.md",
                    content: `${lines.join("\n")}\n`,
                },
            ],
        };
    },
};
function isCodexFile(file) {
    const relative = normalizeRelative(file.relativePath).toLowerCase();
    const base = basenamePosix(relative);
    if (base !== "agents.md" && base !== "agents.override.md")
        return false;
    // Antigravity owns `.agents/AGENTS.md`; Codex keeps root and other AGENTS.md files.
    if (relative === ".agents/agents.md" || relative.endsWith("/.agents/agents.md")) {
        return false;
    }
    return true;
}
//# sourceMappingURL=codex.js.map