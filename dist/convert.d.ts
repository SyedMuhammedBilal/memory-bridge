import type { RenderedFile } from "./adapter.js";
import type { MemoryDocument } from "./schema.js";
export interface ConvertOptions {
    from?: string;
    to: string;
    input: string;
}
export interface ConvertResult {
    from: string;
    to: string;
    input: string;
    document: MemoryDocument;
    files: RenderedFile[];
    duplicatesRemoved: number;
}
export declare function convertMemory(options: ConvertOptions): Promise<ConvertResult>;
//# sourceMappingURL=convert.d.ts.map