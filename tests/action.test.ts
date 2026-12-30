import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { repoRoot, tempDir, writeTree } from "./helpers.js";

const MARKETPLACE_COLORS = new Set([
  "white",
  "yellow",
  "blue",
  "green",
  "orange",
  "red",
  "purple",
  "gray-dark",
]);

const OMITTED_FEATHER_ICONS = new Set([
  "coffee",
  "columns",
  "divide-circle",
  "divide-square",
  "divide",
  "frown",
  "hexagon",
  "key",
  "meh",
  "mouse-pointer",
  "smile",
  "tool",
  "x-octagon",
]);

const FEATHER_ICONS = new Set([
  "activity",
  "airplay",
  "alert-circle",
  "alert-octagon",
  "alert-triangle",
  "align-center",
  "align-justify",
  "align-left",
  "align-right",
  "anchor",
  "aperture",
  "archive",
  "arrow-down-circle",
  "arrow-down-left",
  "arrow-down-right",
  "arrow-down",
  "arrow-left-circle",
  "arrow-left",
  "arrow-right-circle",
  "arrow-right",
  "arrow-up-circle",
  "arrow-up-left",
  "arrow-up-right",
  "arrow-up",
  "at-sign",
  "award",
  "bar-chart-2",
  "bar-chart",
  "battery-charging",
  "battery",
  "bell-off",
  "bell",
  "bluetooth",
  "bold",
  "book-open",
  "book",
  "bookmark",
  "box",
  "briefcase",
  "calendar",
  "camera-off",
  "camera",
  "cast",
  "check-circle",
  "check-square",
  "check",
  "chevron-down",
  "chevron-left",
  "chevron-right",
  "chevron-up",
  "chevrons-down",
  "chevrons-left",
  "chevrons-right",
  "chevrons-up",
  "circle",
  "clipboard",
  "clock",
  "cloud-drizzle",
  "cloud-lightning",
  "cloud-off",
  "cloud-rain",
  "cloud-snow",
  "cloud",
  "code",
  "command",
  "compass",
  "copy",
  "corner-down-left",
  "corner-down-right",
  "corner-left-down",
  "corner-left-up",
  "corner-right-down",
  "corner-right-up",
  "corner-up-left",
  "corner-up-right",
  "cpu",
  "credit-card",
  "crop",
  "crosshair",
  "database",
  "delete",
  "disc",
  "dollar-sign",
  "download-cloud",
  "download",
  "droplet",
  "edit-2",
  "edit-3",
  "edit",
  "external-link",
  "eye-off",
  "eye",
  "fast-forward",
  "feather",
  "file-minus",
  "file-plus",
  "file-text",
  "file",
  "film",
  "filter",
  "flag",
  "folder-minus",
  "folder-plus",
  "folder",
  "gift",
  "git-branch",
  "git-commit",
  "git-merge",
  "git-pull-request",
  "globe",
  "grid",
  "hard-drive",
  "hash",
  "headphones",
  "heart",
  "help-circle",
  "home",
  "image",
  "inbox",
  "info",
  "italic",
  "layers",
  "layout",
  "life-buoy",
  "link-2",
  "link",
  "list",
  "loader",
  "lock",
  "log-in",
  "log-out",
  "mail",
  "map-pin",
  "map",
  "maximize-2",
  "maximize",
  "menu",
  "message-circle",
  "message-square",
  "mic-off",
  "mic",
  "minimize-2",
  "minimize",
  "minus-circle",
  "minus-square",
  "minus",
  "monitor",
  "moon",
  "more-horizontal",
  "more-vertical",
  "move",
  "music",
  "navigation-2",
  "navigation",
  "octagon",
  "package",
  "paperclip",
  "pause-circle",
  "pause",
  "percent",
  "phone-call",
  "phone-forwarded",
  "phone-incoming",
  "phone-missed",
  "phone-off",
  "phone-outgoing",
  "phone",
  "pie-chart",
  "play-circle",
  "play",
  "plus-circle",
  "plus-square",
  "plus",
  "pocket",
  "power",
  "printer",
  "radio",
  "refresh-ccw",
  "refresh-cw",
  "repeat",
  "rewind",
  "rotate-ccw",
  "rotate-cw",
  "rss",
  "save",
  "scissors",
  "search",
  "send",
  "server",
  "settings",
  "share-2",
  "share",
  "shield-off",
  "shield",
  "shopping-bag",
  "shopping-cart",
  "shuffle",
  "sidebar",
  "skip-back",
  "skip-forward",
  "slash",
  "sliders",
  "smartphone",
  "speaker",
  "square",
  "star",
  "stop-circle",
  "sun",
  "sunrise",
  "sunset",
  "table",
  "tablet",
  "tag",
  "target",
  "terminal",
  "thermometer",
  "thumbs-down",
  "thumbs-up",
  "toggle-left",
  "toggle-right",
  "trash-2",
  "trash",
  "trending-down",
  "trending-up",
  "triangle",
  "truck",
  "tv",
  "type",
  "umbrella",
  "underline",
  "unlock",
  "upload-cloud",
  "upload",
  "user-check",
  "user-minus",
  "user-plus",
  "user-x",
  "user",
  "users",
  "video-off",
  "video",
  "voicemail",
  "volume-1",
  "volume-2",
  "volume-x",
  "volume",
  "watch",
  "wifi-off",
  "wifi",
  "wind",
  "x-circle",
  "x-square",
  "x",
  "zap-off",
  "zap",
  "zoom-in",
  "zoom-out",
]);

const GENERIC_ACTION_NAMES = new Set([
  "lint",
  "test",
  "build",
  "deploy",
  "publish",
  "release",
  "github",
  "action",
  "actions",
]);

const RESERVED_NAME_TERMS = [/\bgithub\b/i, /\bocto?cat\b/i];

interface ActionInput {
  description?: string;
  required?: string;
  default?: string;
}

interface ActionMetadata {
  name?: string;
  author?: string;
  description?: string;
  branding: { icon?: string; color?: string };
  inputs: Record<string, ActionInput>;
  outputs: Record<string, { description?: string; value?: string }>;
  runsUsing?: string;
  runScript?: string;
  shell?: string;
  raw: string;
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseActionMetadata(raw: string): ActionMetadata {
  const metadata: ActionMetadata = {
    branding: {},
    inputs: {},
    outputs: {},
    raw,
  };

  let section: "root" | "branding" | "inputs" | "outputs" | "runs" = "root";
  let currentInput: string | undefined;
  let currentOutput: string | undefined;
  let inRunBlock = false;
  const runLines: string[] = [];

  for (const line of raw.split(/\r?\n/)) {
    if (inRunBlock) {
      if (line.startsWith("        ") || line.trim() === "") {
        runLines.push(line.replace(/^        /, ""));
        continue;
      }
      inRunBlock = false;
    }

    if (/^branding:\s*$/.test(line)) {
      section = "branding";
      continue;
    }
    if (/^inputs:\s*$/.test(line)) {
      section = "inputs";
      currentInput = undefined;
      continue;
    }
    if (/^outputs:\s*$/.test(line)) {
      section = "outputs";
      currentOutput = undefined;
      continue;
    }
    if (/^runs:\s*$/.test(line)) {
      section = "runs";
      continue;
    }

    const root = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (root && !line.startsWith(" ")) {
      section = "root";
      const key = root[1] ?? "";
      const value = unquote(root[2] ?? "");
      if (key === "name") metadata.name = value;
      if (key === "author") metadata.author = value;
      if (key === "description") metadata.description = value;
      continue;
    }

    if (section === "branding") {
      const nested = line.match(/^  ([A-Za-z0-9_-]+):\s*(.*)$/);
      if (nested?.[1] === "icon") metadata.branding.icon = unquote(nested[2] ?? "");
      if (nested?.[1] === "color") metadata.branding.color = unquote(nested[2] ?? "");
      continue;
    }

    if (section === "inputs") {
      const inputId = line.match(/^  ([A-Za-z0-9_-]+):\s*$/);
      if (inputId?.[1]) {
        currentInput = inputId[1];
        metadata.inputs[currentInput] = {};
        continue;
      }
      const field = line.match(/^    ([A-Za-z0-9_-]+):\s*(.*)$/);
      if (field && currentInput) {
        const key = field[1] as keyof ActionInput;
        metadata.inputs[currentInput]![key] = unquote(field[2] ?? "");
      }
      continue;
    }

    if (section === "outputs") {
      const outputId = line.match(/^  ([A-Za-z0-9_-]+):\s*$/);
      if (outputId?.[1]) {
        currentOutput = outputId[1];
        metadata.outputs[currentOutput] = {};
        continue;
      }
      const field = line.match(/^    ([A-Za-z0-9_-]+):\s*(.*)$/);
      if (field && currentOutput) {
        const key = field[1] ?? "";
        if (key === "description" || key === "value") {
          metadata.outputs[currentOutput]![key] = unquote(field[2] ?? "");
        }
      }
      continue;
    }

    if (section === "runs") {
      const using = line.match(/^  using:\s*(.*)$/);
      if (using) metadata.runsUsing = unquote(using[1] ?? "");
      const shell = line.match(/^      shell:\s*(.*)$/);
      if (shell) metadata.shell = unquote(shell[1] ?? "");
      if (/^      run:\s*\|/.test(line)) {
        inRunBlock = true;
        continue;
      }
      const run = line.match(/^      run:\s*(.*)$/);
      if (run) metadata.runScript = unquote(run[1] ?? "");
    }
  }

  if (runLines.length > 0) {
    metadata.runScript = runLines.join("\n").trimEnd();
  }
  return metadata;
}

function lintCliFlags(): Set<string> {
  const help = readFileSync(path.join(repoRoot, "src", "cli.ts"), "utf8");
  const lintUsage = help.match(/membridge lint <path> ([^\n]+)/);
  assert.ok(lintUsage?.[1], "CLI help must document lint flags");
  const flags = new Set<string>();
  for (const match of lintUsage[1].matchAll(/--([a-z0-9-]+)/g)) {
    flags.add(match[1] ?? "");
  }
  return flags;
}

async function runAction(options: {
  cwd?: string;
  path?: string;
  strict?: string;
  staleDays?: string;
  from?: string;
}): Promise<{ code: number; stdout: string; stderr: string; outputs: Record<string, string> }> {
  const outputDir = await mkdtemp(path.join(os.tmpdir(), "memory-bridge-action-"));
  const outputFile = path.join(outputDir, "github-output");
  await writeFile(outputFile, "", "utf8");

  const result = spawnSync("bash", [path.join(repoRoot, "scripts", "action-lint.sh")], {
    cwd: options.cwd ?? repoRoot,
    encoding: "utf8",
    env: {
      ...process.env,
      ACTION_PATH: repoRoot,
      INPUT_PATH: options.path ?? ".",
      INPUT_STRICT: options.strict ?? "true",
      INPUT_STALE_DAYS: options.staleDays ?? "",
      INPUT_FROM: options.from ?? "",
      GITHUB_OUTPUT: outputFile,
    },
  });

  const outputs: Record<string, string> = {};
  for (const line of readFileSync(outputFile, "utf8").split(/\r?\n/)) {
    if (!line) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    outputs[line.slice(0, eq)] = line.slice(eq + 1);
  }

  return {
    code: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    outputs,
  };
}

describe("GitHub Action Marketplace metadata", () => {
  const metadata = parseActionMetadata(
    readFileSync(path.join(repoRoot, "action.yml"), "utf8"),
  );

  it("declares a unique Marketplace-friendly name, author, and short description", () => {
    assert.equal(metadata.name, "Memory Bridge Lint");
    assert.ok(metadata.name);
    assert.ok(metadata.name.length <= 100);
    assert.equal(GENERIC_ACTION_NAMES.has(metadata.name.toLowerCase()), false);
    for (const reserved of RESERVED_NAME_TERMS) {
      assert.equal(reserved.test(metadata.name), false);
    }
    assert.equal(metadata.author, "Syed Belal");
    assert.ok(metadata.description);
    assert.ok(
      metadata.description.length <= 125,
      `description is ${metadata.description.length} characters`,
    );
    assert.match(metadata.description, /lint/i);
  });

  it("uses a supported Marketplace branding icon and color", () => {
    assert.ok(metadata.branding.icon);
    assert.equal(OMITTED_FEATHER_ICONS.has(metadata.branding.icon), false);
    assert.equal(FEATHER_ICONS.has(metadata.branding.icon), true);
    assert.ok(metadata.branding.color);
    assert.equal(MARKETPLACE_COLORS.has(metadata.branding.color), true);
  });

  it("maps inputs to membridge lint flags and documents defaults", () => {
    const flags = lintCliFlags();
    assert.deepEqual(Object.keys(metadata.inputs).sort(), [
      "from",
      "path",
      "stale-days",
      "strict",
    ]);
    assert.equal(metadata.inputs.path?.default, ".");
    assert.equal(metadata.inputs.strict?.default, "true");
    assert.equal(metadata.inputs["stale-days"]?.default, "");
    assert.equal(metadata.inputs.from?.default, "");
    for (const [name, input] of Object.entries(metadata.inputs)) {
      assert.ok(input.description, `${name} needs a description`);
    }
    assert.equal(flags.has("from"), true);
    assert.equal(flags.has("stale-days"), true);
    assert.equal(flags.has("strict"), true);
    assert.equal(flags.has("format"), true);
  });

  it("runs as a composite bash action and keeps inputs out of the shell source", () => {
    assert.equal(metadata.runsUsing, "composite");
    assert.equal(metadata.shell, "bash");
    assert.ok(metadata.runScript);
    assert.match(metadata.runScript, /scripts\/action-lint\.sh/);
    assert.doesNotMatch(metadata.runScript, /\$\{\{\s*inputs\./);
    assert.match(metadata.raw, /INPUT_PATH: \$\{\{ inputs\.path \}\}/);
    assert.match(metadata.raw, /INPUT_STRICT: \$\{\{ inputs\.strict \}\}/);
    assert.match(metadata.raw, /INPUT_STALE_DAYS: \$\{\{ inputs\.stale-days \}\}/);
    assert.match(metadata.raw, /INPUT_FROM: \$\{\{ inputs\.from \}\}/);
    assert.match(metadata.raw, /action-lint\.sh/);

    const script = readFileSync(path.join(repoRoot, "scripts", "action-lint.sh"), "utf8");
    assert.match(script, /--format github/);
    assert.match(script, /--strict/);
    assert.match(script, /--stale-days/);
    assert.match(script, /--from/);
    assert.doesNotMatch(script, /\$\{\{\s*inputs\./);
  });

  it("exposes warning, info, findings, and summary outputs", () => {
    assert.deepEqual(Object.keys(metadata.outputs).sort(), [
      "findings",
      "info",
      "summary",
      "warnings",
    ]);
    for (const [name, output] of Object.entries(metadata.outputs)) {
      assert.ok(output.description, `${name} needs a description`);
      assert.match(output.value ?? "", /steps\.lint\.outputs\./);
    }
  });
});

describe("GitHub Actions CI workflows", () => {
  it("keeps the badge CI action matrix on ubuntu and windows only", () => {
    const ci = readFileSync(path.join(repoRoot, ".github", "workflows", "ci.yml"), "utf8");
    assert.match(ci, /node-version: \[20, 22\]/);
    assert.match(ci, /os: \[ubuntu-latest, windows-latest\]/);
    assert.doesNotMatch(ci, /macos-latest/);
  });

  it("runs the macOS action smoke test on demand and weekly", () => {
    const macos = readFileSync(
      path.join(repoRoot, ".github", "workflows", "action-macos.yml"),
      "utf8",
    );
    assert.match(macos, /workflow_dispatch:/);
    assert.match(macos, /schedule:/);
    assert.match(macos, /runs-on: macos-latest/);
    assert.doesNotMatch(macos, /pull_request:/);
    assert.doesNotMatch(macos, /^\s*push:/m);
  });

  it("passes lint step outputs through env instead of shell interpolation", () => {
    for (const workflow of ["ci.yml", "action-macos.yml"]) {
      const contents = readFileSync(
        path.join(repoRoot, ".github", "workflows", workflow),
        "utf8",
      );
      const checkStep = contents.match(
        /- name: Check action outputs\n[\s\S]*?(?=\n {2}[a-z]|\n*$)/,
      );
      assert.ok(checkStep?.[0], `${workflow} must define Check action outputs`);
      assert.match(checkStep[0], /LINT_WARNINGS: \$\{\{ steps\.lint\.outputs\.warnings \}\}/);
      assert.match(checkStep[0], /LINT_FINDINGS: \$\{\{ steps\.lint\.outputs\.findings \}\}/);
      assert.match(checkStep[0], /LINT_SUMMARY: \$\{\{ steps\.lint\.outputs\.summary \}\}/);
      assert.match(checkStep[0], /test "\$LINT_WARNINGS" = "0"/);
      assert.match(checkStep[0], /test "\$LINT_FINDINGS" -ge 1/);
      assert.match(checkStep[0], /printf '%s\\n' "\$LINT_SUMMARY"/);
      assert.doesNotMatch(
        checkStep[0],
        /run: \|[\s\S]*\$\{\{\s*steps\.lint\.outputs\./,
      );
    }
  });
});

describe("GitHub Action composite lint command", () => {
  it("emits GitHub annotations, writes count outputs, and stays green without warnings", async () => {
    const result = await runAction({
      path: "examples/grok-bot",
      from: "grok-bot",
      strict: "true",
    });
    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stdout, /::notice /);
    assert.equal(result.outputs.warnings, "0");
    assert.ok(Number(result.outputs.findings) >= 1);
    assert.equal(
      Number(result.outputs.findings),
      Number(result.outputs.warnings) + Number(result.outputs.info),
    );
    const summary = JSON.parse(result.outputs.summary ?? "") as {
      warnings: number;
      findings: number;
    };
    assert.equal(summary.warnings, 0);
    assert.equal(summary.findings, Number(result.outputs.findings));
  });

  it("fails on warnings when strict is true and still records outputs", async () => {
    const dir = await tempDir();
    await writeTree(dir, {
      "MEMORY.md": `# Memory

## Behavior

- Always run npm test before opening a pull request.
- Always run npm test before opening a pull request.
`,
    });

    const strict = await runAction({
      cwd: repoRoot,
      path: dir,
      from: "markdown",
      strict: "true",
    });
    assert.equal(strict.code, 1, strict.stderr);
    assert.match(strict.stdout, /::warning /);
    assert.ok(Number(strict.outputs.warnings) >= 1);

    const relaxed = await runAction({
      path: dir,
      from: "markdown",
      strict: "false",
    });
    assert.equal(relaxed.code, 0, relaxed.stderr);
    assert.ok(Number(relaxed.outputs.warnings) >= 1);
  });

  it("passes stale-days through to the CLI", async () => {
    const result = await runAction({
      path: "examples/grok-bot",
      from: "grok-bot",
      staleDays: "1",
      strict: "false",
    });
    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stdout, /stale-age|::warning |::notice /);
  });

  it("treats path, from, and stale-days as data rather than shell source", async () => {
    const marker = path.join(await tempDir(), "injected");
    const result = await runAction({
      path: `.; touch ${marker}`,
      from: `markdown; touch ${marker}`,
      staleDays: `1; touch ${marker}`,
      strict: "false",
    });
    assert.notEqual(result.code, 0);
    assert.equal(
      spawnSync("test", ["-e", marker]).status,
      1,
      "action inputs must not execute injected shell commands",
    );
  });
});
