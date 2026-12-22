import { describe, expect, it } from "vitest";
import { EditorState, Text, type Transaction, type TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { deleteCharBackward, deleteCharForward, selectAll } from "@codemirror/commands";
import { FRONT_MATTER_WRITE } from "../doc/frontMatterWrite";
import { clampToBody, frontMatterGuard, protectedPrefix } from "./frontMatterGuard";
import { silentJump } from "./silent";

const FRONT = "---\ntitle: 标题\ntags: [a, b]\n---\n";
const DOC = `${FRONT}\n# 正文\n\n第一段\n`;
/** 正文第一行（收尾 --- 后面的空行）的起点 */
const BODY = FRONT.length;

function stateOf(doc = DOC, anchor?: number, head?: number): EditorState {
  return EditorState.create({
    doc,
    selection: anchor === undefined ? undefined : { anchor, head },
    extensions: [frontMatterGuard()],
  });
}

/** 命令只需要 state 与 dispatch，这里给一个够用的替身，不必真起一个 EditorView。 */
function run(state: EditorState, command: (view: EditorView) => boolean): EditorState {
  let next = state;
  const view = {
    state,
    dispatch: (tr: Transaction) => {
      next = tr.state;
    },
  } as unknown as EditorView;
  command(view);
  return next;
}

/** 模拟在光标处打字：和输入法一样带 input.type，改动落在选区上。 */
function type(state: EditorState, text: string): EditorState {
  return state.update(state.replaceSelection(text)).state;
}

/** 走一次带过滤器的更新，拿回结果状态。 */
function apply(state: EditorState, spec: TransactionSpec): EditorState {
  return state.update(spec).state;
}

describe("protectedPrefix", () => {
  it("禁区盖住整块 front-matter 与收尾 --- 后的换行", () => {
    expect(protectedPrefix(Text.of(DOC.split("\n")))).toBe(BODY);
  });

  it("没有 front-matter 时禁区长度是 0", () => {
    expect(protectedPrefix(Text.of("# 标题\n\n正文\n".split("\n")))).toBe(0);
    expect(protectedPrefix(Text.of(["---", "正文"].join("\n").split("\n")))).toBe(0);
  });
});

describe("frontMatterGuard 删除", () => {
  it("在正文开头按退格删不掉收尾的 ---", () => {
    const before = stateOf(DOC, BODY);
    const after = run(before, deleteCharBackward);
    expect(after.doc.toString()).toBe(DOC);
    expect(after.selection.main.head).toBe(BODY);
  });

  it("在正文开头按 Delete 删的是正文，不会动收尾的 ---", () => {
    const before = stateOf(DOC, BODY);
    const after = run(before, deleteCharForward);
    expect(after.doc.toString()).toBe(`${FRONT}# 正文\n\n第一段\n`);
  });

  it("光标落在折叠块里时，打字改不动元数据", () => {
    const before = stateOf(DOC, 4);
    expect(type(before, "x").doc.toString()).toBe(DOC);
  });
});

describe("frontMatterGuard 选区与格式", () => {
  it("全选只圈住正文，替换也碰不到 front-matter", () => {
    const all = run(stateOf(DOC, BODY), selectAll);
    expect(all.selection.main.from).toBe(BODY);
    expect(all.selection.main.to).toBe(DOC.length);
    expect(type(all, "新正文").doc.toString()).toBe(`${FRONT}新正文`);
  });

  it("伸进 front-matter 的改写整条丢弃（块级格式、跨区替换都一样）", () => {
    const state = stateOf(DOC, BODY);
    const line1 = state.doc.line(1);
    const heading = apply(state, {
      changes: { from: line1.from, to: line1.to, insert: "# ---" },
      userEvent: "input.type",
    });
    expect(heading.doc.toString()).toBe(DOC);

    const closing = state.doc.line(4);
    const bullet = apply(state, {
      changes: { from: closing.from, to: closing.to, insert: "- ---" },
      userEvent: "input.type",
    });
    expect(bullet.doc.toString()).toBe(DOC);

    const spanning = apply(state, { changes: { from: 0, to: BODY + 2, insert: "x" } });
    expect(spanning.doc.toString()).toBe(DOC);
  });

  it("落进折叠块的光标夹回正文开头，并保留用户事件与跳转标注", () => {
    const state = stateOf(DOC, BODY);
    const clicked = state.update({
      selection: { anchor: 0, head: 0 },
      userEvent: "select.pointer",
    });
    expect(clicked.state.selection.main.head).toBe(BODY);
    expect(clicked.isUserEvent("select.pointer")).toBe(true);

    const dragged = apply(state, { selection: { anchor: 2, head: 6 } });
    expect(dragged.selection.main.anchor).toBe(BODY);
    expect(dragged.selection.main.head).toBe(BODY);

    const jumped = state.update({
      selection: { anchor: 3 },
      annotations: silentJump.of(true),
    });
    expect(jumped.state.selection.main.head).toBe(BODY);
    expect(jumped.annotation(silentJump)).toBe(true);
  });
});

describe("frontMatterGuard 程序化写入", () => {
  it("带通行证的写入可以改 front-matter，改完光标仍留在正文", () => {
    const state = stateOf(DOC, BODY);
    const from = DOC.indexOf("标题");
    const edit = { from, to: from + 2, insert: "新题" };
    expect(apply(state, { changes: edit }).doc.toString()).toBe(DOC);

    const trusted = apply(state, { changes: edit, userEvent: FRONT_MATTER_WRITE });
    expect(trusted.doc.toString()).toContain("title: 新题");
    expect(trusted.selection.main.head).toBe(BODY);
  });

  it("写入把 front-matter 改短之后，光标按新的正文起点重新夹", () => {
    const doc = "---\ntitle: x\ntags: [a]\n---\n\n正文\n";
    const state = stateOf(doc, doc.length);
    const next = "---\ntitle: x\n---\n\n正文\n";
    const rebuilt = apply(state, {
      changes: { from: 0, to: doc.length, insert: next },
      userEvent: FRONT_MATTER_WRITE,
    });
    expect(rebuilt.doc.toString()).toBe(next);
    expect(rebuilt.selection.main.head).toBeGreaterThanOrEqual(protectedPrefix(rebuilt.doc));
  });

  it("可以在没有 front-matter 的文档里新建一份，光标落到正文", () => {
    const plain = "# 标题\n\n正文\n";
    const next = `---\ntitle: 标题\n---\n\n${plain}`;
    const state = stateOf(plain, 0);
    const built = apply(state, {
      changes: { from: 0, to: plain.length, insert: next },
      userEvent: FRONT_MATTER_WRITE,
    });
    expect(built.doc.toString()).toBe(next);
    expect(built.selection.main.head).toBe(protectedPrefix(built.doc));
  });
});

describe("frontMatterGuard 边界", () => {
  it("收尾 --- 就在文末、末尾没有换行时，输入先补换行再落字", () => {
    const doc = "---\ntitle: x\n---";
    const state = stateOf(doc, doc.length);
    const typed = type(state, "正文");
    expect(typed.doc.toString()).toBe(`${doc}\n正文`);
    expect(typed.selection.main.head).toBe(doc.length + 3);
  });

  it("没有 front-matter 的文档照常编辑", () => {
    const plain = "# 标题\n\n正文\n";
    const state = stateOf(plain, 0);
    expect(type(state, "前缀").doc.toString()).toBe(`前缀${plain}`);
  });
});

describe("clampToBody", () => {
  it("本来就在正文里的选区原样返回 null", () => {
    const state = stateOf(DOC, BODY, BODY + 2);
    expect(clampToBody(state.selection, BODY)).toBeNull();
  });

  it("端点落在禁区里的选区被抬到正文开头", () => {
    const state = stateOf(DOC, 0, 5);
    const clamped = clampToBody(state.selection, BODY);
    expect(clamped?.main.from).toBe(BODY);
    expect(clamped?.main.to).toBe(BODY);
  });
});
