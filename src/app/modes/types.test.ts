import { describe, expect, it } from "vitest";
import { commonView } from "./types";
import type { ViewMode } from "./types";

/** 顶栏那组控件改的是所有窗格，它只该在"各栏本来就一样"时点亮某一档。 */
describe("commonView", () => {
  it("各栏都是同一档时返回那一档", () => {
    expect(commonView(["source", "source", "source"])).toBe("source");
  });

  it("单栏就是它自己", () => {
    const one: ViewMode[] = ["wysiwyg"];
    expect(commonView(one)).toBe("wysiwyg");
  });

  it("各栏不同时返回 null：一个都不点亮", () => {
    expect(commonView(["wysiwyg", "source"])).toBeNull();
  });

  it("只有一栏不同也算不同", () => {
    expect(commonView(["hybrid", "hybrid", "source"])).toBeNull();
  });

  it("没有窗格时返回 null", () => {
    expect(commonView([])).toBeNull();
  });
});
