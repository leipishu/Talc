import { describe, expect, it } from "vitest";
import { composeBlock, extKindOf, parseBlock } from "./blockSource";

describe("extKindOf", () => {
  it("认别名，不认无关语言", () => {
    expect(extKindOf("math")).toBe("math");
    expect(extKindOf("latex")).toBe("math");
    expect(extKindOf("mermaid")).toBe("mermaid");
    expect(extKindOf("whiteboard")).toBe("canvas");
    expect(extKindOf("```mermaid")).toBe("mermaid");
    expect(extKindOf("  ~~~canvas")).toBe("canvas");
    expect(extKindOf("ts")).toBeNull();
    expect(extKindOf("")).toBeNull();
  });

  it("带附加信息的围栏只取第一个词", () => {
    expect(extKindOf("mermaid title=流程")).toBe("mermaid");
  });
});

describe("parseBlock / composeBlock", () => {
  it("去掉围栏只留内容", () => {
    expect(parseBlock("mermaid", "```mermaid\nflowchart TD\n  A --> B\n```")).toBe(
      "flowchart TD\n  A --> B",
    );
    expect(parseBlock("math", "$$\nE = mc^2\n$$")).toBe("E = mc^2");
    expect(parseBlock("math", "$$x$$")).toBe("x");
  });

  it("空块与无围栏文本原样处理", () => {
    expect(parseBlock("canvas", "")).toBe("");
    expect(parseBlock("canvas", '{"w":960}')).toBe('{"w":960}');
  });

  it("写回时公式用 $$，其余用围栏", () => {
    expect(composeBlock("math", "a^2")).toBe("$$\na^2\n$$");
    expect(composeBlock("mermaid", "flowchart TD")).toBe("```mermaid\nflowchart TD\n```");
    expect(composeBlock("canvas", "{}")).toBe("```canvas\n{}\n```");
  });

  it("往返一次不变", () => {
    const source = composeBlock("mermaid", "flowchart TD\n  A --> B");
    expect(parseBlock("mermaid", source)).toBe("flowchart TD\n  A --> B");
  });
});
