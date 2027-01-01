import path from "node:path";
export function toPosix(filePath) {
    return filePath.split(path.sep).join("/");
}
export function normalizeRelative(filePath) {
    return toPosix(filePath).replace(/^\.\//, "");
}
export function basenamePosix(filePath) {
    const posix = normalizeRelative(filePath);
    const parts = posix.split("/");
    return parts[parts.length - 1] ?? posix;
}
/** Generic README.md files document a folder; they are not memory stores. */
export function isGenericReadme(filePath) {
    return basenamePosix(filePath).toLowerCase() === "readme.md";
}
export function dirnamePosix(filePath) {
    const posix = normalizeRelative(filePath);
    const index = posix.lastIndexOf("/");
    return index === -1 ? "" : posix.slice(0, index);
}
export function matchFilePattern(relativePath, pattern) {
    const file = normalizeRelative(relativePath);
    const glob = normalizeRelative(pattern);
    return globToRegExp(glob).test(file);
}
export function matchesAnyPattern(relativePath, patterns) {
    return patterns.some((pattern) => matchFilePattern(relativePath, pattern));
}
function globToRegExp(glob) {
    let regex = "^";
    for (let i = 0; i < glob.length; i += 1) {
        const char = glob[i];
        const next = glob[i + 1];
        if (char === "*" && next === "*") {
            const after = glob[i + 2];
            if (after === "/") {
                regex += "(?:.*/)?";
                i += 2;
            }
            else {
                regex += ".*";
                i += 1;
            }
            continue;
        }
        if (char === "*") {
            regex += "[^/]*";
            continue;
        }
        if (char === "?") {
            regex += "[^/]";
            continue;
        }
        if (char !== undefined && /[.+^${}()|[\]\\]/.test(char)) {
            regex += `\\${char}`;
            continue;
        }
        regex += char ?? "";
    }
    regex += "$";
    return new RegExp(regex, "i");
}
export function slugify(value) {
    const slug = value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
    return slug === "" ? "entry" : slug.slice(0, 60);
}
//# sourceMappingURL=paths.js.map