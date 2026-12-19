import { describe, expect, it } from "vitest";
import { TABLE_KEY, readTableMode, writeTableMode } from "./tableMode";

describe("readTableMode", () => {
  it("reads the stored grid preference", () => {
    const source = {
      getItem: (key: string) => (key === TABLE_KEY ? "grid" : null),
      setItem: () => {},
    };
    expect(readTableMode(source)).toBe("grid");
  });

  it("defaults to the overview list for unknown values", () => {
    const source = { getItem: () => "cards", setItem: () => {} };
    expect(readTableMode(source)).toBe("list");
  });

  it("falls back to list when storage is unavailable", () => {
    expect(readTableMode(null)).toBe("list");
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {},
    };
    expect(readTableMode(broken)).toBe("list");
  });
});

describe("writeTableMode", () => {
  it("persists the table mode without throwing on quota errors", () => {
    const writes: Array<[string, string]> = [];
    writeTableMode("grid", {
      getItem: () => null,
      setItem: (key, value) => writes.push([key, value]),
    });
    expect(writes).toEqual([[TABLE_KEY, "grid"]]);
    const broken = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(() => writeTableMode("list", broken)).not.toThrow();
  });
});
