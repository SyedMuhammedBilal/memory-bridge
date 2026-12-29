import type { MemoryCategory, MemoryEntity } from "./schema.js";
export declare function normalizeContent(content: string): string;
export declare function entityKey(entity: MemoryEntity | undefined): string;
export declare function dedupeKey(category: MemoryCategory, content: string, entity?: MemoryEntity): string;
export declare function stableId(category: MemoryCategory, content: string, entity?: MemoryEntity): string;
//# sourceMappingURL=ids.d.ts.map