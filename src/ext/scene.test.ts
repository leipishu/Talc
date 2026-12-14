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

  it("行式写法：矩形、箭头、文字与颜色", () => {
    const scene = parseScene(
      [
        'rect 40 40 200 100 "写作"',
        "arrow 240 90 360 90",
        'rect 360 40 200 100 "导出" blue',
        'text 40 200 "说明"',
      ].join("\n"),
    );
    expect(scene).not.toBeNull();
    expect(scene?.elements).toHaveLength(4);
    expect(scene?.elements[0]).toMatchObject({
      t: "rect",
      x: 40,
      y: 40,
      w: 200,
      h: 100,
      text: "写作",
    });
    expect(scene?.elements[1]).toMatchObject({ t: "arrow", x: 240, y: 90, x2: 360, y2: 90 });
    expect(scene?.elements[2]).toMatchObject({ t: "rect", color: "blue" });
    expect(scene?.elements[3]).toMatchObject({ t: "text", text: "说明" });
    // 画布按内容外扩：最右 560 + 48
    expect(scene?.w).toBe(608);
  });

  it("行式写法认不出图元时返回 null", () => {
    expect(parseScene("画点什么吧")).toBeNull();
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
