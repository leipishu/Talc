import { describe, expect, it } from "vitest";
import { markdownLanguage } from "@codemirror/lang-markdown";
import { relaxedEmphasis } from "./markdownEmphasis";

const PARSER = (
  markdownLanguage.parser as unknown as {
    configure(extensions: unknown[]): typeof markdownLanguage.parser;
  }
).configure([relaxedEmphasis]);

function marks(source: string): { name: string; from: number; to: number }[] {
  const out: { name: string; from: number; to: number }[] = [];
  PARSER.parse(source).iterate({
    enter(node) {
      if (["StrongEmphasis", "Emphasis", "Strikethrough"].includes(node.name)) {
        out.push({ name: node.name, from: node.from, to: node.to });
      }
    },
  });
  return out;
}

describe("relaxed emphasis parser", () => {
  it("parses emphasis adjacent to Chinese punctuation", () => {
    expect(marks("**《标题》**说")).toEqual([{ name: "StrongEmphasis", from: 0, to: 8 }]);
    expect(marks("**“引号”**说")).toEqual([{ name: "StrongEmphasis", from: 0, to: 8 }]);
    expect(marks("前面**（括号）**后面")).toEqual([{ name: "StrongEmphasis", from: 2, to: 10 }]);
    expect(marks("~~《标题》~~后面")).toEqual([{ name: "Strikethrough", from: 0, to: 8 }]);
  });

  it("never produces overlapping emphasis spans for mispaired punctuation", () => {
    const source = "**《生化危机》**里的保护伞公司**唯一有能力管理风险的人**";
    const found = marks(source);
    expect(found.map((mark) => source.slice(mark.from, mark.to))).toEqual([
      "**《生化危机》**",
      "**唯一有能力管理风险的人**",
    ]);
    for (let i = 0; i < found.length; i += 1) {
      for (let j = i + 1; j < found.length; j += 1) {
        const a = found[i];
        const b = found[j];
        if (!a || !b) continue;
        expect(a.to <= b.from || b.to <= a.from).toBe(true);
      }
    }
  });

  it("tolerates spaces between punctuation and the marker", () => {
    expect(marks("*《生化危机》 *").map((mark) => mark.name)).toEqual(["Emphasis"]);
    expect(marks("前* 《生化危机》*").map((mark) => mark.name)).toEqual(["Emphasis"]);
    expect(marks("**《生化危机》 **").map((mark) => mark.name)).toEqual(["StrongEmphasis"]);
  });

  it("keeps whitespace and intraword underscore rules", () => {
    expect(marks("a * b * c")).toEqual([]);
    expect(marks("foo_bar_baz")).toEqual([]);
    expect(marks("foo*bar*baz")).toEqual([{ name: "Emphasis", from: 3, to: 8 }]);
  });

  it("keeps mixed triple-run nesting from the default parser", () => {
    const source = "***limits* more**";
    const found = marks(source);
    expect(found.map((mark) => [mark.name, source.slice(mark.from, mark.to)])).toEqual([
      ["StrongEmphasis", "***limits* more**"],
      ["Emphasis", "*limits*"],
    ]);
  });

  it("keeps nested and multi-star semantics", () => {
    expect(marks("***a***").map((mark) => mark.name)).toEqual(["Emphasis", "StrongEmphasis"]);
    expect(marks("****a****").map((mark) => mark.name)).toEqual([
      "StrongEmphasis",
      "StrongEmphasis",
    ]);
    expect(marks("**a *b* c**").map((mark) => mark.name)).toEqual(["StrongEmphasis", "Emphasis"]);
  });
});
