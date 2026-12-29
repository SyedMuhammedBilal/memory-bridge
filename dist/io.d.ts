import type { RenderedFile } from "./adapter.js";
export declare function pathExists(target: string): Promise<boolean>;
export declare function writeRenderedFiles(options: {
    outputPath: string;
    files: RenderedFile[];
    force: boolean;
}): Promise<string[]>;
export declare function formatDryRun(files: RenderedFile[]): string;
//# sourceMappingURL=io.d.ts.map