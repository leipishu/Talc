// 纯逻辑单测：node --test tools/version-release.test.mjs
import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { SYNC_TARGETS, cargoLockMatches, computeVersionInfo } from "./version-lib.mjs";
import { extractReleaseMetadata, isReleaseCommit } from "./release-lib.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

describe("version-lib", () => {
  it("computes release, beta, and alpha versions from isBetaAlpha", () => {
    assert.equal(
      computeVersionInfo({ version: "0.1.0", isBetaAlpha: "R", BetaAlphaVersion: 1 }).version,
      "0.1.0",
    );
    assert.equal(
      computeVersionInfo({ version: "0.1.0", isBetaAlpha: "", BetaAlphaVersion: 1 }).version,
      "0.1.0",
    );
    assert.equal(
      computeVersionInfo({ version: "0.1.0", isBetaAlpha: false, BetaAlphaVersion: 1 }).version,
      "0.1.0",
    );
    assert.equal(
      computeVersionInfo({ version: "0.1.0", isBetaAlpha: "B", BetaAlphaVersion: 2 }).version,
      "0.1.0-beta-2",
    );
    assert.equal(
      computeVersionInfo({ version: "0.1.0", isBetaAlpha: "A", BetaAlphaVersion: 1 }).version,
      "0.1.0-alpha-1",
    );
  });

  it("syncs every target file from the current repository", () => {
    const info = computeVersionInfo({ version: "0.1.0", isBetaAlpha: "A", BetaAlphaVersion: 1 });
    for (const target of SYNC_TARGETS) {
      const current = readFileSync(join(root, target.path), "utf8");
      const updated = target.transform(current, info.version);
      assert.ok(updated.includes(info.version), `${target.path} should contain ${info.version}`);
      // 幂等性：再次同步不应产生 diff
      assert.equal(target.transform(updated, info.version), updated);
    }
    const lock = readFileSync(join(root, "Cargo.lock"), "utf8");
    const currentInfo = computeVersionInfo(
      JSON.parse(readFileSync(join(root, "version.json"), "utf8")),
    );
    assert.ok(cargoLockMatches(lock, currentInfo.version));
    assert.ok(!cargoLockMatches(lock, "9.9.9-alpha-1"));
  });
});

describe("release-lib", () => {
  it("detects chore(release) commits", () => {
    assert.ok(isReleaseCommit("chore(release): 0.1.0-alpha-1\n\nnotes"));
    assert.ok(isReleaseCommit("chore(release)!: 1.0.0"));
    assert.ok(!isReleaseCommit("feat(app): release something"));
    assert.ok(!isReleaseCommit("chore(version): 0.1.0-alpha-1"));
  });

  it("uses commit body as release notes and strips co-author trailers", () => {
    const info = computeVersionInfo({ version: "0.1.0", isBetaAlpha: "A", BetaAlphaVersion: 1 });
    const msg = [
      "chore(release): 0.1.0-alpha-1",
      "",
      "- 测试 alpha 胶囊显示",
      "- 测试自动打 tag 与安装包上传",
      "",
      "Co-authored-by: Someone <someone@example.com>",
    ].join("\n");
    const meta = extractReleaseMetadata(msg, info);
    assert.equal(meta.title, "Talc v0.1.0-alpha-1");
    assert.equal(meta.notes, "- 测试 alpha 胶囊显示\n- 测试自动打 tag 与安装包上传");
  });

  it("supports Release-Title and Release-Notes blocks", () => {
    const info = computeVersionInfo({ version: "1.0.0", isBetaAlpha: "B", BetaAlphaVersion: 2 });
    const msg = [
      "chore(release): 1.0.0-beta-2",
      "",
      "普通说明段落会被忽略，因为指定了 Release-Notes。",
      "Release-Title: 自定义标题",
      "Release-Notes:",
      "第一条说明",
      "第二条说明",
      "",
      "Signed-off-by: A <a@b.c>",
    ].join("\n");
    const meta = extractReleaseMetadata(msg, info);
    assert.equal(meta.title, "自定义标题");
    assert.equal(meta.notes, "第一条说明\n第二条说明");
  });
});
