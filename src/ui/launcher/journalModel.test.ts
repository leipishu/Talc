import { describe, expect, it } from "vitest";
import {
  activitySeries,
  keyOf,
  monthCells,
  monthWords,
  shiftMonth,
  totalWords,
  writingStreak,
} from "./journalModel";

describe("journalModel", () => {
  it("builds Monday-first month cells and shifts months", () => {
    const cursor = new Date(2026, 11, 1);
    const cells = monthCells(cursor);
    expect(cells.length % 7).toBe(0);
    expect(cells.filter(Boolean)).toHaveLength(31);
    const first = cells.findIndex(Boolean);
    expect(first).toBe(1);
    expect(cells[first]?.getDay()).toBe(2);
    expect(shiftMonth(cursor, 1).getMonth()).toBe(0);
  });

  it("sums month and total words from daily activity", () => {
    const days = { "2026-11-30": 100, "2026-12-01": 200, "2026-12-19": 50 };
    expect(monthWords(days, new Date(2026, 11, 19))).toBe(250);
    expect(totalWords(days)).toBe(350);
  });

  it("builds a stable trailing activity series", () => {
    const series = activitySeries({ "2026-12-19": 30 }, new Date(2026, 11, 19), 3);
    expect(series.map((item) => item.key)).toEqual(["2026-12-17", "2026-12-18", "2026-12-19"]);
    expect(series.map((item) => item.words)).toEqual([0, 0, 30]);
  });

  it("counts a streak through today or yesterday", () => {
    const end = new Date(2026, 11, 19);
    expect(writingStreak({ [keyOf(end)]: 20, "2026-12-18": 10 }, end)).toBe(2);
    expect(writingStreak({ "2026-12-18": 10, "2026-12-17": 5 }, end)).toBe(2);
    expect(writingStreak({ "2026-12-16": 10 }, end)).toBe(0);
  });
});
