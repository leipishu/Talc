import { describe, expect, it } from "vitest";
import versionConfig from "../../version.json";
import { APP_VERSION_INFO, computeVersionInfo, resolveChannel } from "./version";

describe("version source of truth", () => {
  it("resolves isBetaAlpha flags case-insensitively with R / empty / false as release", () => {
    expect(resolveChannel("A")).toBe("alpha");
    expect(resolveChannel("a")).toBe("alpha");
    expect(resolveChannel("alpha")).toBe("alpha");
    expect(resolveChannel("B")).toBe("beta");
    expect(resolveChannel("b")).toBe("beta");
    expect(resolveChannel("R")).toBeNull();
    expect(resolveChannel("r")).toBeNull();
    expect(resolveChannel("")).toBeNull();
    expect(resolveChannel("  ")).toBeNull();
    expect(resolveChannel(false)).toBeNull();
    expect(resolveChannel(null)).toBeNull();
    expect(resolveChannel(undefined)).toBeNull();
  });

  it("builds 0.1.0-alpha-1 style semver and tags", () => {
    expect(computeVersionInfo({ version: "0.1.0", isBetaAlpha: "A", BetaAlphaVersion: 1 })).toEqual(
      {
        base: "0.1.0",
        channel: "alpha",
        suffixNumber: "1",
        version: "0.1.0-alpha-1",
        tag: "v0.1.0-alpha-1",
        isPrerelease: true,
        channelLabel: "Alpha 1",
      },
    );
    expect(
      computeVersionInfo({ version: "0.2.0", isBetaAlpha: "B", BetaAlphaVersion: 3 }).version,
    ).toBe("0.2.0-beta-3");
    expect(
      computeVersionInfo({ version: "0.2.0", isBetaAlpha: "B", BetaAlphaVersion: "" }).version,
    ).toBe("0.2.0-beta");
  });

  it("omits all suffixes for release builds", () => {
    for (const flag of ["R", "", false] as const) {
      const info = computeVersionInfo({
        version: "1.2.3",
        isBetaAlpha: flag,
        BetaAlphaVersion: 9,
      });
      expect(info.version).toBe("1.2.3");
      expect(info.tag).toBe("v1.2.3");
      expect(info.isPrerelease).toBe(false);
      expect(info.channelLabel).toBeNull();
    }
  });

  it("exposes the root version.json as the current build version", () => {
    const expected = computeVersionInfo(versionConfig);
    expect(APP_VERSION_INFO.version).toBe(expected.version);
    expect(APP_VERSION_INFO.tag).toBe(expected.tag);
  });
});
