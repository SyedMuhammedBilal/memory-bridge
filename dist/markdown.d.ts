import { type MemoryCategory, type MemoryEntity } from "./schema.js";
export interface MarkdownBlock {
    headingPath: string[];
    section?: string;
    entity?: MemoryEntity;
    lines: string[];
}
export declare function extractLearnedDate(text: string): {
    learnedAt?: string;
    content: string;
};
export declare function stripBullet(text: string): string;
export declare function isBullet(line: string): boolean;
export declare function headingLevel(line: string): number | undefined;
export declare function headingText(line: string): string;
export declare function parseEntityHeading(text: string): MemoryEntity | undefined;
export declare function categoryFromHeading(text: string): MemoryCategory | undefined;
export declare function splitMarkdownBlocks(body: string): MarkdownBlock[];
export declare function blockCategory(block: MarkdownBlock, fallback: MemoryCategory): MemoryCategory;
export declare function blockSection(block: MarkdownBlock): string | undefined;
export interface ParsedMarkdownItem {
    content: string;
    learnedAt?: string;
}
export declare function itemsFromBlock(block: MarkdownBlock): ParsedMarkdownItem[];
export declare function isoDateFromUnknown(value: unknown): string | undefined;
export declare function formatLearnedPrefix(learnedAt: string | undefined): string;
//# sourceMappingURL=markdown.d.ts.map