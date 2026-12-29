import type { MemorySource } from "./schema.js";
export declare function formatSourceComment(source: MemorySource | undefined): string;
export declare function parseSourceComment(text: string): MemorySource | undefined;
export declare function stripHtmlComments(text: string): string;
export declare function isHtmlCommentOnly(text: string): boolean;
export declare function isGeneratedPlaceholder(text: string): boolean;
export declare function extractEntityPrefix(content: string): {
    content: string;
    entity?: {
        kind: string;
        name: string;
    };
};
//# sourceMappingURL=provenance.d.ts.map