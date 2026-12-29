export function splitFrontmatter(text) {
    const normalized = text.replace(/^\uFEFF/, "");
    if (!normalized.startsWith("---\n") && !normalized.startsWith("---\r\n")) {
        return { data: {}, body: normalized, raw: "" };
    }
    const lines = normalized.split(/\r?\n/);
    let end = -1;
    for (let i = 1; i < lines.length; i += 1) {
        if (lines[i] === "---") {
            end = i;
            break;
        }
    }
    if (end === -1) {
        return { data: {}, body: normalized, raw: "" };
    }
    const rawLines = lines.slice(1, end);
    const body = lines.slice(end + 1).join("\n").replace(/^\n/, "");
    return {
        data: parseSimpleYaml(rawLines),
        body,
        raw: rawLines.join("\n"),
    };
}
export function renderFrontmatter(data) {
    const keys = Object.keys(data);
    if (keys.length === 0)
        return "";
    const lines = ["---"];
    for (const key of keys) {
        const value = data[key];
        if (value === undefined)
            continue;
        if (Array.isArray(value)) {
            lines.push(`${key}:`);
            for (const item of value) {
                lines.push(`  - ${formatYamlScalar(item)}`);
            }
            continue;
        }
        lines.push(`${key}: ${formatYamlScalar(value)}`);
    }
    lines.push("---", "");
    return lines.join("\n");
}
function parseSimpleYaml(lines) {
    const data = {};
    let currentKey;
    let currentList;
    const flushList = () => {
        if (currentKey !== undefined && currentList !== undefined) {
            data[currentKey] = currentList;
        }
        currentKey = undefined;
        currentList = undefined;
    };
    for (const rawLine of lines) {
        if (rawLine.trim() === "" || rawLine.trim().startsWith("#")) {
            continue;
        }
        const listMatch = rawLine.match(/^\s+-\s+(.*)$/);
        if (listMatch && currentList) {
            currentList.push(parseYamlScalar(listMatch[1] ?? ""));
            continue;
        }
        flushList();
        const kv = rawLine.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
        if (!kv)
            continue;
        const key = kv[1] ?? "";
        const rest = kv[2] ?? "";
        if (rest === "") {
            currentKey = key;
            currentList = [];
            continue;
        }
        data[key] = parseYamlScalar(rest);
    }
    flushList();
    return data;
}
function parseYamlScalar(value) {
    const trimmed = stripInlineComment(value).trim();
    if ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
        (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
        return trimmed.slice(1, -1);
    }
    if (trimmed === "true")
        return true;
    if (trimmed === "false")
        return false;
    if (trimmed === "null" || trimmed === "~")
        return null;
    if (/^-?\d+$/.test(trimmed))
        return Number(trimmed);
    if (trimmed.includes(",") && !trimmed.includes(" ")) {
        return trimmed;
    }
    return trimmed;
}
function stripInlineComment(value) {
    let inSingle = false;
    let inDouble = false;
    for (let i = 0; i < value.length; i += 1) {
        const char = value[i];
        if (char === "'" && !inDouble)
            inSingle = !inSingle;
        if (char === '"' && !inSingle)
            inDouble = !inDouble;
        if (char === "#" && !inSingle && !inDouble) {
            return value.slice(0, i);
        }
    }
    return value;
}
function formatYamlScalar(value) {
    if (typeof value === "boolean" || typeof value === "number") {
        return String(value);
    }
    if (value === null)
        return "null";
    const text = String(value);
    if (text === "" || /[:#{}[\],&*?]|^\s|\s$/.test(text)) {
        return JSON.stringify(text);
    }
    return text;
}
export function yamlString(data, key) {
    const value = data[key];
    return typeof value === "string" && value.trim() !== "" ? value : undefined;
}
export function yamlBoolean(data, key) {
    const value = data[key];
    return typeof value === "boolean" ? value : undefined;
}
export function yamlStringList(data, key) {
    const value = data[key];
    if (Array.isArray(value)) {
        return value.map((item) => String(item).trim()).filter(Boolean);
    }
    if (typeof value === "string" && value.trim() !== "") {
        return value
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean);
    }
    return [];
}
//# sourceMappingURL=yaml.js.map