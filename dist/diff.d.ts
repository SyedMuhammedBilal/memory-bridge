import { type LoadedMemory } from "./load.js";
import type { MemoryDocument, MemoryEntry } from "./schema.js";
export interface DiffSide {
    adapter: string;
    path: string;
    total: number;
}
export interface DiffChange {
    topic: string;
    left: MemoryEntry;
    right: MemoryEntry;
    similarity: number;
}
export interface DiffResult {
    left: DiffSide;
    right: DiffSide;
    onlyLeft: MemoryEntry[];
    onlyRight: MemoryEntry[];
    shared: MemoryEntry[];
    changed: DiffChange[];
}
export interface DiffOptions {
    left: string;
    right: string;
    leftFrom?: string;
    rightFrom?: string;
}
export declare function diffPaths(options: DiffOptions): Promise<DiffResult>;
export declare function diffLoaded(left: LoadedMemory, right: LoadedMemory): DiffResult;
export declare function diffDocuments(left: MemoryDocument, right: MemoryDocument): Omit<DiffResult, "left" | "right">;
export declare function formatDiff(result: DiffResult): string;
//# sourceMappingURL=diff.d.ts.map