export declare const SCHEMA_VERSION: "1.0";
export declare const MEMORY_CATEGORIES: readonly ["profile", "behavior", "world", "workstream", "note"];
export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];
export interface MemorySource {
    adapter: string;
    path: string;
    section?: string;
}
export interface MemoryEntity {
    kind: string;
    name: string;
}
export interface MemoryEntry {
    id: string;
    category: MemoryCategory;
    content: string;
    learnedAt?: string;
    source?: MemorySource;
    tags?: string[];
    entity?: MemoryEntity;
}
export interface MemoryDocument {
    schemaVersion: typeof SCHEMA_VERSION;
    entries: MemoryEntry[];
}
export interface DuplicateGroup {
    key: string;
    ids: string[];
    keptId: string;
}
export declare function isMemoryCategory(value: unknown): value is MemoryCategory;
export declare function isIsoDate(value: unknown): value is string;
export declare function emptyDocument(): MemoryDocument;
export declare function assertMemoryDocument(value: unknown): MemoryDocument;
export declare function assertMemoryEntry(value: unknown, index: number): MemoryEntry;
export declare function uniqueSorted(values: string[]): string[];
export declare function cloneEntry(entry: MemoryEntry): MemoryEntry;
//# sourceMappingURL=schema.d.ts.map