export function filesMatching(files, predicate) {
    return files.filter(predicate);
}
export function findFile(files, relativePath) {
    const needle = relativePath.replace(/\\/g, "/").toLowerCase();
    return files.find((file) => file.relativePath.replace(/\\/g, "/").toLowerCase() === needle);
}
//# sourceMappingURL=adapter.js.map