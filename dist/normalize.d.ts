import { type DuplicateGroup, type MemoryDocument, type MemoryEntry, type MemorySource } from "./schema.js";
export interface NormalizeResult {
    document: MemoryDocument;
    duplicates: DuplicateGroup[];
}
export declare function createEntry(input: {
    category: MemoryEntry["category"];
    content: string;
    learnedAt?: string;
    source?: MemorySource;
    tags?: string[];
    entity?: MemoryEntry["entity"];
}): MemoryEntry;
export declare function normalizeDocument(document: MemoryDocument): NormalizeResult;
export declare function compareEntries(a: MemoryEntry, b: MemoryEntry): number;
export declare function countByCategory(entries: MemoryEntry[]): Record<MemoryEntry["category"], number>;
//# sourceMappingURL=normalize.d.ts.map