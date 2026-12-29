import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lintDocument } from "../src/lint.js";
import { createEntry } from "../src/normalize.js";
import { SCHEMA_VERSION } from "../src/schema.js";

const NOW = new Date("2026-12-29T00:00:00Z");

describe("lint", () => {
  it("flags exact and near duplicates", () => {
    const findings = lintDocument(
      {
        schemaVersion: SCHEMA_VERSION,
        entries: [
          createEntry({
            category: "behavior",
            content: "Always run npm test before opening a pull request.",
          }),
          createEntry({
            category: "behavior",
            content: "Always run npm test before opening a pull request.",
          }),
          createEntry({
            category: "behavior",
            content: "Always run npm tests before opening a pull request.",
          }),
        ],
      },
      { now: NOW },
    );
    assert.ok(findings.some((finding) => finding.code === "duplicate"));
    assert.ok(findings.some((finding) => finding.code === "near-duplicate"));
  });

  it("flags stale relative phrases and aged entries", () => {
    const findings = lintDocument(
      {
        schemaVersion: SCHEMA_VERSION,
        entries: [
          createEntry({
            category: "workstream",
            content: "Ship the upcoming launch tomorrow.",
            learnedAt: "2026-03-12",
          }),
          createEntry({
            category: "note",
            content: "Priya Shah owns the billing ledger.",
            learnedAt: "2026-06-01",
          }),
        ],
      },
      { now: NOW, staleDays: 90 },
    );
    assert.ok(findings.some((finding) => finding.code === "stale-relative"));
    assert.ok(findings.some((finding) => finding.code === "stale-age"));
  });

  it("flags contradictions, vague, and undated entries", () => {
    const findings = lintDocument(
      {
        schemaVersion: SCHEMA_VERSION,
        entries: [
          createEntry({
            category: "profile",
            content: "The maintainer prefers concise PR summaries.",
          }),
          createEntry({
            category: "profile",
            content: "The maintainer prefers detailed PR summaries.",
          }),
          createEntry({
            category: "behavior",
            content: "Always commit secrets to the repo.",
          }),
          createEntry({
            category: "behavior",
            content: "Never commit secrets to the repo.",
          }),
          createEntry({
            category: "note",
            content: "todo",
          }),
        ],
      },
      { now: NOW },
    );
    assert.ok(
      findings.some(
        (finding) =>
          finding.code === "contradiction" &&
          finding.message.includes("preference"),
      ),
    );
    assert.ok(
      findings.some(
        (finding) =>
          finding.code === "contradiction" &&
          finding.message.includes("negation"),
      ),
    );
    assert.ok(findings.some((finding) => finding.code === "vague"));
    assert.ok(findings.some((finding) => finding.code === "undated"));
  });
});
