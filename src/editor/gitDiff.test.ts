import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { gitBaselineField, gitMarksField, setGitBaseline } from "./gitDiffState";
import type { GitMarks } from "./gitDiffModel";

/** 行标必须在事务里同步算完：等 dispatch 之后、或者等保存之后才算，
 *  表现就是「敲完字要过一会儿色条才出现」。 */

function withBaseline(doc: string, baseline: readonly string[] | null): EditorState {
  const state = EditorState.create({ doc, extensions: [gitBaselineField, gitMarksField] });
  return state.update({ effects: setGitBaseline.of(baseline) }).state;
}

function marks(state: EditorState): GitMarks {
  return state.field(gitMarksField);
}

describe("git diff 行标的接线", () => {
  it("基线写入后按当前文档算行标", () => {
    const state = withBaseline("a\nb", ["a", "B"]);
    expect([...marks(state).modified]).toEqual([2]);
  });

  it("敲一个字当场重算，不用再等一次 dispatch", () => {
    const state = withBaseline("a\nb", ["a", "b"]);
    expect(marks(state).modified.size).toBe(0);

    const next = state.update({ changes: { from: 2, to: 3, insert: "B" } }).state;
    expect([...marks(next).modified]).toEqual([2]);
  });

  it("新起一行算新增", () => {
    const state = withBaseline("a\nb", ["a", "b"]);
    const next = state.update({ changes: { from: 1, insert: "\nnew" } }).state;
    expect([...marks(next).added]).toEqual([2]);
  });

  it("没有基线就一行都不画", () => {
    const state = withBaseline("a\nb", null);
    const next = state.update({ changes: { from: 2, to: 3, insert: "B" } }).state;
    expect(marks(next).added.size + marks(next).modified.size).toBe(0);
  });

  it("未跟踪文件（空基线）整篇算新增", () => {
    const state = withBaseline("a\nb", []);
    expect([...marks(state).added]).toEqual([1, 2]);
  });
});
