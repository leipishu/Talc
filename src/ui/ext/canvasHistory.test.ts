import { describe, expect, it } from "vitest";
import type { Scene } from "../../ext/scene";
import { SceneHistory } from "./canvasHistory";

const a: Scene = { w: 960, h: 540, elements: [] };
const b: Scene = { w: 960, h: 540, elements: [{ t: "text", x: 0, y: 0, text: "b" }] };
const c: Scene = { w: 960, h: 540, elements: [{ t: "text", x: 0, y: 0, text: "c" }] };

describe("SceneHistory", () => {
  it("撤销回到上一份，重做再回来", () => {
    const history = new SceneHistory();
    history.push(a);
    expect(history.canUndo).toBe(true);
    expect(history.undo(b)).toEqual(a);
    expect(history.canRedo).toBe(true);
    expect(history.redo(a)).toEqual(b);
  });

  it("新操作清掉重做栈", () => {
    const history = new SceneHistory();
    history.push(a);
    history.undo(b);
    history.push(c);
    expect(history.canRedo).toBe(false);
  });

  it("空栈撤销返回 null；drop 只撤最后一步", () => {
    const history = new SceneHistory();
    expect(history.undo(a)).toBeNull();
    history.push(a);
    history.drop();
    expect(history.canUndo).toBe(false);
  });
});
