import { describe, expect, it } from "vitest";
import { menuPosition } from "./githubMenuPlacement";

const card = { width: 260, height: 190 };
const screen = { width: 1000, height: 700 };

function anchor(left: number, top: number) {
  return { left, right: left + 40, top, bottom: top + 30 };
}

describe("GitHub 菜单落点", () => {
  it("空间够时贴在按钮下方", () => {
    expect(menuPosition(anchor(120, 200), card, screen)).toEqual({ left: 120, top: 236 });
  });

  it("右边放不下时贴着按钮右缘，不越出视口", () => {
    const box = menuPosition(anchor(960, 200), card, screen);
    expect(box.left).toBe(732);
    expect(box.left + card.width).toBeLessThanOrEqual(screen.width - 8);
  });

  it("下边放不下时翻到按钮上方", () => {
    expect(menuPosition(anchor(120, 640), card, screen)).toEqual({ left: 120, top: 444 });
  });

  it("上下都放不下时夹回视口", () => {
    const tall = { width: 260, height: 680 };
    const box = menuPosition(anchor(120, 100), tall, screen);
    expect(box.top).toBe(12);
    expect(box.top + 680).toBeLessThanOrEqual(screen.height - 8);
  });

  it("窗口比卡片窄时仍留 8px 边距", () => {
    const box = menuPosition(anchor(160, 200), card, { width: 200, height: 700 });
    expect(box.left).toBe(8);
  });
});
