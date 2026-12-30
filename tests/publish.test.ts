import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { repoRoot } from "./helpers.js";

interface PackageManifest {
  name?: string;
  version?: string;
  publishConfig?: { access?: string };
  bin?: Record<string, string>;
}

describe("npm publish bin entries", () => {
  it("publishes as the scoped @syedbielal/membridge package", () => {
    const manifest = JSON.parse(
      readFileSync(path.join(repoRoot, "package.json"), "utf8"),
    ) as PackageManifest;

    assert.equal(manifest.name, "@syedbielal/membridge");
    assert.equal(manifest.version, "0.3.0");
    assert.equal(manifest.publishConfig?.access, "public");
  });

  it("keeps canonical bin paths that npm publish will not rewrite", () => {
    const manifest = JSON.parse(
      readFileSync(path.join(repoRoot, "package.json"), "utf8"),
    ) as PackageManifest;

    assert.deepEqual(manifest.bin, {
      membridge: "dist/cli.js",
      "memory-bridge": "dist/cli.js",
    });

    for (const [name, target] of Object.entries(manifest.bin ?? {})) {
      assert.equal(
        target.startsWith("./") || target.startsWith("/") || target.includes(".."),
        false,
        `bin[${name}] must be a package-relative path without a ./ prefix`,
      );
    }
  });

  it("npm publish --dry-run emits no bin warnings", () => {
    const result = spawnSync(
      "npm",
      ["publish", "--dry-run", "--ignore-scripts"],
      {
        cwd: repoRoot,
        encoding: "utf8",
        env: process.env,
      },
    );
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;

    assert.equal(result.status, 0, output);
    assert.doesNotMatch(output, /bin\[/);
    assert.doesNotMatch(output, /script name/);
    assert.doesNotMatch(output, /auto-corrected some errors/);
    assert.doesNotMatch(output, /invalid and removed/);
  });
});
