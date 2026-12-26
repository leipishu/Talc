import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { history, undo } from "@codemirror/commands";
import type { EditorView } from "@codemirror/view";
import { diskTextSpec } from "./diskSpec";

function applyThenUndo(current: string, next: string, addToHistory: boolean): string {
  let state = EditorState.create({ doc: current, extensions: [history()] });
  state = state.update(diskTextSpec(current, next, addToHistory)).state;
  const view = {
    get state() {
      return state;
    },
    dispatch: (tr: { state: EditorState }) => {
      state = tr.state;
    },
  };
  undo(view as unknown as EditorView);
  return state.doc.toString();
}

describe("applyDiskText 的撤销语义", () => {
  it("外部重载不进撤销栈：Ctrl+Z 不会把旧版本撤回来", () => {
    expect(applyThenUndo("本地旧内容", "外部新版本", false)).toBe("外部新版本");
  });

  it("默认仍可撤销：改名联动等程序化改写保持原有撤销行为", () => {
    expect(applyThenUndo("[[旧名]] 正文", "[[新名]] 正文", true)).toBe("[[旧名]] 正文");
  });
});
