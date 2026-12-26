import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { undo } from "@codemirror/commands";
import { EditorSession, type SessionStore } from "./session";
import { COMPS } from "./modes";
import { createEditorState } from "./base";
import type { FeatureMode } from "../../app/features";
import type { ViewMode } from "../../app/modes/types";

interface FakeStore extends SessionStore {
  states: Map<string, EditorState>;
  views: EditorView[];
}

function makeStore(): FakeStore {
  const states = new Map<string, EditorState>();
  const views: EditorView[] = [];
  return {
    states,
    views,
    stateFor: (key) => states.get(key) ?? null,
    saveState: (key, state) => {
      states.set(key, state);
    },
    dropState: (key) => {
      states.delete(key);
    },
    viewFor: () => views[0] ?? null,
    keepView: (view) => {
      views[0] = view;
    },
    forgetView: (view) => {
      if (views[0] === view) views.length = 0;
    },
    scroll: () => 0,
    saveScroll: () => undefined,
  };
}

const MODE_ID: FeatureMode = "blog";

function build(doc: string): EditorState {
  return createEditorState(doc, {
    mode: "source" as ViewMode,
    modeId: MODE_ID,
    editable: true,
    comps: COMPS,
    onChange: () => undefined,
  });
}

let host: HTMLDivElement;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
});

afterEach(() => {
  host.remove();
});

function makeSession(store: FakeStore, source: { key: () => string; text: () => string }) {
  return new EditorSession({
    host,
    modeId: MODE_ID,
    comps: COMPS,
    store,
    source: {
      key: source.key,
      text: source.text,
      mode: () => "source",
    },
    build,
  });
}

function viewOf(session: EditorSession): EditorView {
  const view = session.current;
  if (!view) throw new Error("编辑器视图尚未挂载");
  return view;
}

describe("EditorSession 状态切换（真实 DOM）", () => {
  it("切标签保存旧状态并恢复撤销栈，切回来正文与历史都在", () => {
    const store = makeStore();
    let key = "blog:a";
    let text = "第一篇文章";
    const session = makeSession(store, { key: () => key, text: () => text });
    session.mount();

    const view = viewOf(session);
    view.dispatch({ changes: { from: view.state.doc.length, insert: " 追加" } });
    expect(view.state.doc.toString()).toBe("第一篇文章 追加");

    key = "blog:b";
    text = "第二篇文章";
    session.open();
    expect(session.documentKey).toBe("blog:b");
    expect(view.state.doc.toString()).toBe("第二篇文章");
    expect(store.states.get("blog:a")?.doc.toString()).toBe("第一篇文章 追加");

    key = "blog:a";
    text = "第一篇文章";
    session.open();
    expect(view.state.doc.toString()).toBe("第一篇文章 追加");
    // 撤销栈随状态一起恢复：一次撤销回到追加前
    undo(view);
    expect(view.state.doc.toString()).toBe("第一篇文章");

    session.destroy();
  });

  it("补读只接受空文档：用户已经敲了字就不覆盖", () => {
    const store = makeStore();
    const session = makeSession(store, { key: () => "blog:a", text: () => "" });
    session.mount();
    const view = viewOf(session);

    session.adoptText("磁盘上的正文");
    expect(view.state.doc.toString()).toBe("磁盘上的正文");

    view.dispatch({ changes: { from: view.state.doc.length, insert: "本地输入" } });
    session.adoptText("另一份磁盘正文");
    expect(view.state.doc.toString()).toBe("磁盘上的正文本地输入");
    session.destroy();
  });

  it("卸载后重新挂载：从缓存状态恢复正文", () => {
    const store = makeStore();
    const session = makeSession(store, { key: () => "blog:a", text: () => "正文" });
    session.mount();
    const view = viewOf(session);
    view.dispatch({ changes: { from: view.state.doc.length, insert: "!" } });
    session.destroy();
    expect(store.states.get("blog:a")?.doc.toString()).toBe("正文!");
    expect(host.contains(view.dom)).toBe(false);

    const second = makeSession(store, { key: () => "blog:a", text: () => "正文" });
    second.mount();
    expect(viewOf(second).state.doc.toString()).toBe("正文!");
    second.destroy();
  });
});

describe("EditorSession 整篇替换（真实 DOM）", () => {
  it("外部重载 reset 丢弃撤销栈，replace 保留历史", () => {
    const store = makeStore();
    const session = makeSession(store, { key: () => "blog:a", text: () => "旧正文" });
    session.mount();
    const view = viewOf(session);
    view.dispatch({ changes: { from: 0, to: 1, insert: "新" } });
    expect(view.state.doc.toString()).toBe("新正文");

    session.replace("整篇替换");
    expect(view.state.doc.toString()).toBe("整篇替换");
    // 撤销栈保留：撤销能回到替换前的内容（与刚输入的一步相邻，被合并成同一步）
    undo(view);
    expect(view.state.doc.toString()).toBe("旧正文");

    session.reset("磁盘重载");
    expect(view.state.doc.toString()).toBe("磁盘重载");
    undo(view);
    expect(view.state.doc.toString()).toBe("磁盘重载");
    session.destroy();
  });
});
