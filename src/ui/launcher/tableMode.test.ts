import { describe, expect, it } from "vitest";
import { TABLE_KEY, readTableMode, writeTableMode } from "./tableMode";

describe("readTableMode", () => {
  it("reads the stored list preference", () => {
    const source = {
      getItem: (key: string) => (key === TABLE_KEY ? "list" : null),
      setItem: () => {},
    };
    expect(readTableMode(source)).toBe("list");
  });

  it("falls back to grid for unknown values", () => {
    const source = { getItem: () => "cards", setItem: () => {} };
    expect(readTableMode(source)).toBe("grid");
  });

  it("falls back to grid when storage is unavailable", () => {
    expect(readTableMode(null)).toBe("grid");
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {},
    };
    expect(readTableMode(broken)).toBe("grid");
  });
});

describe("writeTableMode", () => {
  it("persists the table mode without throwing on quota errors", () => {
    const writes: Array<[string, string]> = [];
    writeTableMode("list", {
      getItem: () => null,
      setItem: (key, value) => writes.push([key, value]),
    });
    expect(writes).toEqual([[TABLE_KEY, "list"]]);
    const broken = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(() => writeTableMode("grid", broken)).not.toThrow();
  });
});
