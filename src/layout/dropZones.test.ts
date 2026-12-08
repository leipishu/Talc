import { describe, expect, it } from "vitest";
import { previewOf, zoneAt, zonesOf } from "./dropZones";
import type { Box } from "./dropZones";

const pane: Box = { left: 0, top: 0, width: 800, height: 600 };

describe("zonesOf", () => {
  it("边带夹在上下限之间，中心始终保留", () => {
    const zones = zonesOf(pane);
    expect(zones.bandX).toBe(160);
    expect(zones.bandY).toBe(140);
    expect(zones.center.width).toBe(480);
    expect(zones.center.height).toBe(320);
  });

  it("窄窗格不会让中心消失", () => {
    const zones = zonesOf({ left: 0, top: 0, width: 120, height: 120 });
    expect(zones.bandX).toBeLessThanOrEqual(36);
    expect(zones.center.width).toBeGreaterThan(0);
  });
});

describe("zoneAt", () => {
  it("四条边与中心各自命中", () => {
    expect(zoneAt(40, 300, pane)).toBe("left");
    expect(zoneAt(760, 300, pane)).toBe("right");
    expect(zoneAt(400, 30, pane)).toBe("top");
    expect(zoneAt(400, 570, pane)).toBe("bottom");
    expect(zoneAt(400, 300, pane)).toBe("center");
  });

  it("角上按最近的那条边算，不再左右优先", () => {
    // 右上角：离上边 20、离右边 20；按各自边带归一化后右边更近（20/160 < 20/140）
    expect(zoneAt(780, 20, pane)).toBe("right");
    // 左上角：离左边 10、离上边 40 → 左边
    expect(zoneAt(10, 40, pane)).toBe("left");
    // 左下角：离下边 5、离左边 60 → 下边
    expect(zoneAt(60, 595, pane)).toBe("bottom");
  });

  it("指针在窗格之外返回 null", () => {
    expect(zoneAt(-1, 300, pane)).toBeNull();
    expect(zoneAt(801, 300, pane)).toBeNull();
    expect(zoneAt(400, 601, pane)).toBeNull();
  });
});

describe("previewOf", () => {
  it("边带对应一半，中心对应整块", () => {
    expect(previewOf("right", pane)).toEqual({ left: 400, top: 0, width: 400, height: 600 });
    expect(previewOf("bottom", pane)).toEqual({ left: 0, top: 300, width: 800, height: 300 });
    expect(previewOf("center", pane)).toEqual(pane);
  });
});
