import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { repoRoot, tempDir } from "./helpers.js";

interface PackageManifest {
  name?: string;
  version?: string;
  publishConfig?: { access?: string };
  bin?: Record<string, string>;
  files?: string[];
  scripts?: Record<string, string>;
}

describe("npm publish bin entries", () => {
  it("publishes as the scoped @syedbielal/membridge package", () => {
    const manifest = readManifest(repoRoot);

    assert.equal(manifest.name, "@syedbielal/membridge");
    assert.equal(manifest.version, "0.4.1");
    assert.equal(manifest.publishConfig?.access, "public");
  });

  it("keeps canonical bin paths that npm publish will not rewrite", () => {
    const manifest = readManifest(repoRoot);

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

  it("npm publish --dry-run emits no bin warnings", async () => {
    const distBefore = hashDistTree(repoRoot);
    const isolatedRoot = await tempDir("memory-bridge-publish-");

    try {
      copyPublishTree(isolatedRoot, readManifest(repoRoot));

      // npm 10 still runs `prepare` during publish even with --ignore-scripts.
      // Keep that work inside the temp copy so parallel tests can import dist/.
      const result = spawnSync(
        "npm",
        ["publish", "--dry-run", "--ignore-scripts", "--tag", "publish-test"],
        {
          cwd: isolatedRoot,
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
      assert.equal(
        hashDistTree(repoRoot),
        distBefore,
        "publish dry-run must not rewrite the repo dist/ tree",
      );
    } finally {
      rmSync(isolatedRoot, { recursive: true, force: true });
    }
  });
});

function readManifest(root: string): PackageManifest {
  return JSON.parse(
    readFileSync(path.join(root, "package.json"), "utf8"),
  ) as PackageManifest;
}

function copyPublishTree(destination: string, manifest: PackageManifest): void {
  for (const relative of ["package.json", ...(manifest.files ?? [])]) {
    const source = path.join(repoRoot, relative);
    const target = path.join(destination, relative);
    mkdirSync(path.dirname(target), { recursive: true });
    cpSync(source, target, { recursive: true });
  }

  const isolated = JSON.parse(
    readFileSync(path.join(destination, "package.json"), "utf8"),
  ) as PackageManifest & Record<string, unknown>;
  // The published 0.4.1 tarball must not make this dry-run fail for maintainers
  // who are logged in to npm. Bin validation does not depend on the version.
  // Use a non-prerelease throwaway version; npm 11 still requires --tag because
  // 0.0.0 is lower than the published latest.
  isolated.version = "0.0.0";
  isolated.scripts = {};
  writeFileSync(
    path.join(destination, "package.json"),
    `${JSON.stringify(isolated, null, 2)}\n`,
  );
}

function hashDistTree(root: string): string {
  const distRoot = path.join(root, "dist");
  const hash = createHash("sha256");

  const walk = (dir: string): void => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((left, right) =>
      left.name.localeCompare(right.name),
    );
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      hash.update(path.relative(distRoot, fullPath));
      hash.update("\0");
      hash.update(readFileSync(fullPath));
    }
  };

  walk(distRoot);
  return hash.digest("hex");
}
