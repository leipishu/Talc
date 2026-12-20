import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import type { EditorView } from "@codemirror/view";
import {
  calloutAt,
  containerAt,
  insertCallout,
  insertContainer,
  setCalloutKind,
  setContainerKind,
} from "./calloutEdit";

function viewOf(doc: string, from = 0, to = from): EditorView {
  let state = EditorState.create({
    doc,
    selection: { anchor: from, head: to },
    extensions: [markdown({ base: markdownLanguage })],
  });
  const view = {
    get state() {
      return state;
    },
    dispatch(spec: Parameters<EditorState["update"]>[0]) {
      state = state.update(spec).state;
    },
    focus() {
      // node 环境没有焦点
    },
  };
  return view as unknown as EditorView;
}

describe("提示块编辑", () => {
  it("从正文行向上找到提示块类型与标记位置", () => {
    const view = viewOf("> [!IMPORTANT]\n> 第一行\n> 第二行", 18);
    const at = calloutAt(view.state, view.state.selection.main.head);
    expect(at?.kind).toBe("important");
    expect(view.state.sliceDoc(at?.markerFrom, at?.markerTo)).toBe("[!IMPORTANT]");
  });

  it("普通引用不识别为提示块", () => {
    const view = viewOf("> 普通引用", 3);
    expect(calloutAt(view.state, 3)).toBeNull();
  });

  it("修改类型只替换标记，正文保持不变", () => {
    const view = viewOf("> [!NOTE]\n> 正文", 4);
    expect(setCalloutKind(view, "caution", 4)).toBe(true);
    expect(view.state.doc.toString()).toBe("> [!CAUTION]\n> 正文");
  });

  it("空选区插入提示块并把光标放到内容行", () => {
    const view = viewOf("", 0);
    insertCallout(view, "tip");
    expect(view.state.doc.toString()).toBe("> [!TIP]\n> ");
    expect(view.state.selection.main.head).toBe(view.state.doc.length);
  });

  it("选中多行文本时包进提示块", () => {
    const doc = "第一行\n第二行";
    const view = viewOf(doc, 0, doc.length);
    insertCallout(view, "warning");
    expect(view.state.doc.toString()).toBe("> [!WARNING]\n> 第一行\n> 第二行");
  });
});

describe("VitePress 容器编辑", () => {
  it("定位 ::: 容器并读取类型与正文范围", () => {
    const doc = "::: warning 自定义标题\n内容\n:::";
    const view = viewOf(doc, doc.indexOf("内容"));
    const at = containerAt(view.state, view.state.selection.main.head);
    expect(at?.kind).toBe("warning");
    expect(at?.openLine).toBe(1);
    expect(at?.closeLine).toBe(3);
  });

  it("修改容器类型只替换起始行类型名", () => {
    const doc = "::: warning 自定义标题\n内容\n:::";
    const view = viewOf(doc, 0);
    expect(setContainerKind(view, "danger", 0)).toBe(true);
    expect(view.state.doc.toString()).toBe("::: danger 自定义标题\n内容\n:::");
  });

  it("非首行的容器也能用正文位置切换类型", () => {
    const doc = "前文\n\n::: warning 标题\n正文\n:::";
    const view = viewOf(doc, doc.indexOf("正文"));
    const at = containerAt(view.state, view.state.selection.main.head);
    expect(at?.kind).toBe("warning");
    expect(setContainerKind(view, "danger", at?.openFrom)).toBe(true);
    expect(view.state.doc.toString()).toBe("前文\n\n::: danger 标题\n正文\n:::");
  });

  it("空选区插入容器并把光标放到正文行", () => {
    const view = viewOf("", 0);
    insertContainer(view, "tip");
    expect(view.state.doc.toString()).toBe("::: tip\n\n:::");
    expect(view.state.selection.main.head).toBe("::: tip\n".length);
  });

  it("选中多行文本时包进容器", () => {
    const doc = "第一行\n第二行";
    const view = viewOf(doc, 0, doc.length);
    insertContainer(view, "info");
    expect(view.state.doc.toString()).toBe("::: info\n第一行\n第二行\n:::");
  });
});
