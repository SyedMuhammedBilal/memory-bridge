import type { RenderedFile } from "./adapter.js";
import { type MemoryDocument } from "./schema.js";
export declare const SYNC_STRATEGIES: readonly ["merge", "prefer-source", "prefer-target"];
export type SyncStrategy = (typeof SYNC_STRATEGIES)[number];
export interface SyncOptions {
    source: string;
    target: string;
    from?: string;
    to?: string;
    strategy?: SyncStrategy;
    failOnConflict?: boolean;
}
export interface SyncConflictSide {
    id: string;
    content: string;
    path: string;
    section?: string;
}
export interface SyncConflict {
    reason: string;
    source: SyncConflictSide;
    target: SyncConflictSide;
}
export interface SyncResult {
    source: {
        adapter: string;
        path: string;
        total: number;
    };
    target: {
        adapter: string;
        path: string;
        total: number;
    };
    to: string;
    strategy: SyncStrategy;
    document: MemoryDocument;
    files: RenderedFile[];
    addedFromSource: number;
    keptFromTarget: number;
    conflictsResolved: number;
    duplicatesRemoved: number;
    conflicts?: SyncConflict[];
}
export declare function isSyncStrategy(value: string): value is SyncStrategy;
export declare function syncMemory(options: SyncOptions): Promise<SyncResult>;
export declare function mergeDocuments(source: MemoryDocument, target: MemoryDocument, strategy: SyncStrategy): {
    document: MemoryDocument;
    conflictsResolved: number;
    duplicatesRemoved: number;
};
export declare function findSyncConflicts(source: MemoryDocument, target: MemoryDocument, roots: {
    sourcePath: string;
    targetPath: string;
    sourceIsFile?: boolean;
    targetIsFile?: boolean;
}): SyncConflict[];
export declare function formatSyncConflicts(result: SyncResult): string;
export declare function formatSync(result: SyncResult, dryRun: boolean): string;
export declare function targetHasExistingFiles(targetPath: string, files: RenderedFile[]): Promise<boolean>;
//# sourceMappingURL=sync.d.ts.map