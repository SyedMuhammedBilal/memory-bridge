import { basenamePosix, matchesAnyPattern } from "../paths.js";
import { SCHEMA_VERSION, assertMemoryDocument } from "../schema.js";
const FILE_PATTERNS = [
    "*.json",
    "**/*.json",
    "memory.json",
    "memory-bridge.json",
    "canonical.json",
];
export const jsonAdapter = {
    name: "json",
    displayName: "Canonical JSON",
    description: "Raw memory-bridge intermediate representation (schemaVersion 1.0).",
    filePatterns: FILE_PATTERNS,
    detect(context) {
        const matches = context.files.filter((file) => {
            if (!matchesAnyPattern(file.relativePath, FILE_PATTERNS))
                return false;
            return looksLikeCanonical(file.content);
        });
        if (matches.length === 0)
            return undefined;
        return {
            adapter: "json",
            confidence: 0.99,
            files: matches.map((file) => file.relativePath),
            reason: "Found canonical memory-bridge JSON (schemaVersion 1.0).",
        };
    },
    parse(context) {
        const file = context.files.find((item) => looksLikeCanonical(item.content)) ??
            context.files.find((item) => basenamePosix(item.relativePath).toLowerCase().endsWith(".json"));
        if (!file) {
            throw new Error("No canonical JSON memory document found.");
        }
        let parsed;
        try {
            parsed = JSON.parse(file.content);
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            throw new Error(`Invalid JSON in ${file.relativePath}: ${message}`);
        }
        return assertMemoryDocument(parsed);
    },
    render(document) {
        const canonical = {
            schemaVersion: SCHEMA_VERSION,
            entries: document.entries,
        };
        return {
            files: [
                {
                    relativePath: "memory.json",
                    content: `${JSON.stringify(canonical, null, 2)}\n`,
                },
            ],
        };
    },
};
function looksLikeCanonical(content) {
    try {
        const parsed = JSON.parse(content);
        return parsed.schemaVersion === SCHEMA_VERSION && Array.isArray(parsed.entries);
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=json.js.map