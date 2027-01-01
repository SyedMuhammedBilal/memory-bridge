import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { normalizeRelative, toPosix } from "./paths.js";
export const SKIP_DIRS = new Set([
    ".git",
    "node_modules",
    "dist",
    "dist-test",
    "coverage",
    ".next",
    ".turbo",
]);
const TEXT_EXTENSIONS = new Set([
    ".md",
    ".mdc",
    ".markdown",
    ".txt",
    ".json",
    ".yml",
    ".yaml",
]);
const TEXT_BASENAMES = new Set([
    "claude.md",
    "claude.local.md",
    "memory.md",
    "agents.md",
    "agents.override.md",
    ".cursorrules",
    "cursorrules",
    ".windsurfrules",
    "windsurfrules",
    ".clinerules",
    "clinerules",
]);
const MAX_FILE_BYTES = 1_000_000;
export async function collectInput(inputPath) {
    const absolute = path.resolve(inputPath);
    let info;
    try {
        info = await stat(absolute);
    }
    catch {
        throw new Error(`Path not found: ${inputPath}`);
    }
    if (info.isFile()) {
        const content = await readTextFile(absolute);
        const relativePath = path.basename(absolute);
        return {
            inputPath,
            rootPath: path.dirname(absolute),
            files: [
                {
                    relativePath,
                    absolutePath: absolute,
                    content,
                },
            ],
        };
    }
    if (!info.isDirectory()) {
        throw new Error(`Path is neither a file nor a directory: ${inputPath}`);
    }
    const files = [];
    await walk(absolute, absolute, files);
    files.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
    return {
        inputPath,
        rootPath: absolute,
        files,
    };
}
async function walk(root, current, files) {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
        const absolutePath = path.join(current, entry.name);
        if (entry.isDirectory()) {
            if (SKIP_DIRS.has(entry.name))
                continue;
            await walk(root, absolutePath, files);
            continue;
        }
        if (!entry.isFile())
            continue;
        if (!isTextCandidate(entry.name))
            continue;
        const info = await stat(absolutePath);
        if (info.size > MAX_FILE_BYTES)
            continue;
        const relativePath = normalizeRelative(path.relative(root, absolutePath));
        files.push({
            relativePath,
            absolutePath,
            content: await readTextFile(absolutePath),
        });
    }
}
function isTextCandidate(name) {
    const lower = name.toLowerCase();
    if (TEXT_BASENAMES.has(lower))
        return true;
    const ext = path.extname(lower);
    return TEXT_EXTENSIONS.has(ext);
}
async function readTextFile(absolutePath) {
    return readFile(absolutePath, "utf8");
}
export function contextForFiles(inputPath, files) {
    return {
        inputPath,
        rootPath: inputPath,
        files,
    };
}
export function displayPath(rootPath, relativePath) {
    return toPosix(path.join(rootPath, relativePath));
}
/** True when the user pointed at one file, not a directory scan. */
export function isDirectFileTarget(context, file) {
    return (context.files.length === 1 &&
        path.resolve(context.inputPath) === file.absolutePath);
}
//# sourceMappingURL=collect.js.map