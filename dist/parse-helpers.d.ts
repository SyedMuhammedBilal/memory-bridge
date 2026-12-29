import type { CollectedFile } from "./adapter.js";
import type { MemoryCategory, MemoryEntry } from "./schema.js";
export declare function parseMarkdownFile(options: {
    file: CollectedFile;
    adapter: string;
    fallbackCategory: MemoryCategory;
    extraTags?: string[];
    sourceSection?: string;
}): MemoryEntry[];
export declare function documentFromEntries(entries: MemoryEntry[]): {
    schemaVersion: "1.0";
    entries: MemoryEntry[];
};
//# sourceMappingURL=parse-helpers.d.ts.map