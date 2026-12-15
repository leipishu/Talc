import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";
import { describe, expect, it } from "vitest";
import { scanEmbeds } from "./embedScan";

/** 扫描：一篇文档里的嵌入都认出来，代码里的不算。 */

function scan(doc: string) {
  const state = EditorState.create({ doc, extensions: [markdown()] });
  return scanEmbeds(state, { from: 0, to: state.doc.length });
}

describe("scanEmbeds", () => {
  it("三种写法都认，并分开图片与笔记", () => {
    const refs = scan("![说明](a.png)\n\n![[b.png]]\n\n![[笔记]]\n\n@image#1:c.png\n");
    expect(refs.map((ref) => ref.kind)).toEqual(["image", "image", "note", "image"]);
    expect(refs.map((ref) => (ref.kind === "image" ? ref.src : ref.target))).toEqual([
      "a.png",
      "b.png",
      "笔记",
      "c.png",
    ]);
  });

  it("位置覆盖整段写法", () => {
    const doc = "前 ![[笔记#小节]] 后";
    const [ref] = scan(doc);
    expect(doc.slice(ref.from, ref.to)).toBe("![[笔记#小节]]");
    expect(ref).toMatchObject({ kind: "note", heading: "小节" });
  });

  it("围栏与行内代码里的写法不算", () => {
    const refs = scan("```\n![[笔记]]\n```\n\n行内 `![[图.png]]` 不算\n");
    expect(refs).toEqual([]);
  });

  it("引用式图片按定义表解析，定义可以写在文末", () => {
    const refs = scan("![引用式图片][ref-image]\n\n[ref-image]: https://example.com/a.png\n");
    expect(refs).toHaveLength(1);
    expect(refs[0]).toMatchObject({
      kind: "image",
      src: "https://example.com/a.png",
      alt: "引用式图片",
    });
  });

  it("定义地址写成尖括号时去掉尖括号", () => {
    const refs = scan("![图][r]\n\n[r]: <https://example.com/a b.png>\n");
    expect(refs[0]).toMatchObject({ kind: "image", src: "https://example.com/a b.png" });
  });

  it("完整引用式不会被简写规则再匹配一遍", () => {
    const refs = scan("![说明][r]\n\n[r]: a.png\n[说明]: b.png\n");
    expect(refs).toHaveLength(1);
    expect(refs[0]).toMatchObject({ src: "a.png" });
  });
});
