import { describe, expect, it } from "vitest";
import { emptyScene, parseScene, sceneToJson } from "./scene";
import { sceneSvg } from "./sceneSvg";

describe("parseScene", () => {
  it("空串是一张空画布", () => {
    expect(parseScene("   ")).toEqual(emptyScene());
  });

  it("坏 JSON 返回 null", () => {
    expect(parseScene("{ not json")).toBeNull();
  });

  it("丢掉不认识的图元，补默认尺寸", () => {
    const scene = parseScene(
      JSON.stringify({
        w: 100,
        elements: [
          { t: "rect", x: 10, y: 20 },
          { t: "unknown", x: 0, y: 0 },
          { t: "arrow", x: 1, y: 2, x2: 30, y2: 40 },
        ],
      }),
    );
    expect(scene?.w).toBe(240);
    expect(scene?.elements).toHaveLength(2);
    expect(scene?.elements[0]).toMatchObject({ t: "rect", w: 160, h: 90 });
    expect(scene?.elements[1]).toMatchObject({ t: "arrow", x2: 30, y2: 40 });
  });

  it("JSON 往返稳定", () => {
    const scene = { w: 960, h: 540, elements: [{ t: "text" as const, x: 5, y: 6, text: "嗨" }] };
    expect(parseScene(sceneToJson(scene))).toEqual(scene);
  });
});

describe("sceneSvg", () => {
  it("交互模式给图元编号，预览模式不给", () => {
    const scene = {
      w: 960,
      h: 540,
      elements: [{ t: "rect" as const, x: 0, y: 0, w: 100, h: 50, text: "想法" }],
    };
    expect(sceneSvg(scene, { interactive: true })).toContain('data-el="0"');
    expect(sceneSvg(scene)).not.toContain("data-el");
  });

  it("标签里的尖括号被转义", () => {
    const scene = {
      w: 960,
      h: 540,
      elements: [{ t: "text" as const, x: 0, y: 0, text: "<b>" }],
    };
    expect(sceneSvg(scene)).toContain("&lt;b&gt;");
  });

  it("选中项带 is-on 类", () => {
    const scene = {
      w: 960,
      h: 540,
      elements: [{ t: "ellipse" as const, x: 0, y: 0, w: 80, h: 40 }],
    };
    expect(sceneSvg(scene, { interactive: true, selected: [0] })).toContain('class="is-on"');
  });
});
