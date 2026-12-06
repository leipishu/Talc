import { describe, expect, it } from "vitest";
import { emitFlowchart, nextNodeId, parseFlowchart } from "./flowchart";

const SOURCE = [
  "flowchart TD",
  "  A[开始] --> B{判断}",
  "  B -->|是| C[处理]",
  "  B -->|否| D((结束))",
].join("\n");

describe("parseFlowchart", () => {
  it("解析节点、形状与连线标签", () => {
    const chart = parseFlowchart(SOURCE);
    expect(chart).not.toBeNull();
    expect(chart?.header).toBe("flowchart TD");
    expect(chart?.nodes.map((node) => [node.id, node.label, node.shape])).toEqual([
      ["A", "开始", "rect"],
      ["B", "判断", "diamond"],
      ["C", "处理", "rect"],
      ["D", "结束", "circle"],
    ]);
    expect(chart?.edges).toEqual([
      { from: "A", to: "B", label: "" },
      { from: "B", to: "C", label: "是" },
      { from: "B", to: "D", label: "否" },
    ]);
  });

  it("空源码是一张空流程图", () => {
    expect(parseFlowchart("")).toEqual({ header: "flowchart TD", nodes: [], edges: [] });
  });

  it("认不出的语法返回 null，交给源码编辑", () => {
    expect(parseFlowchart("sequenceDiagram\n  A->>B: hi")).toBeNull();
    expect(parseFlowchart("flowchart TD\n  A --> B --> C")).toBeNull();
  });
});

describe("emitFlowchart", () => {
  it("往返一次结构不变", () => {
    const chart = parseFlowchart(SOURCE);
    expect(chart).not.toBeNull();
    if (!chart) return;
    expect(parseFlowchart(emitFlowchart(chart))).toEqual(chart);
  });

  it("默认矩形且标签等于 id 的节点不单独成行", () => {
    const text = emitFlowchart({
      header: "flowchart LR",
      nodes: [
        { id: "A", label: "A", shape: "rect" },
        { id: "B", label: "B", shape: "rect" },
      ],
      edges: [{ from: "A", to: "B", label: "" }],
    });
    expect(text).toBe("flowchart LR\n  A --> B");
  });
});

describe("nextNodeId", () => {
  it("先用字母，用完退到 N 系列", () => {
    const chart = parseFlowchart("flowchart TD\n  A --> B");
    expect(nextNodeId(chart ?? { header: "", nodes: [], edges: [] })).toBe("C");

    const used = Array.from({ length: 26 }, (_, index) => ({
      id: String.fromCharCode(65 + index),
      label: "",
      shape: "rect" as const,
    }));
    expect(nextNodeId({ header: "", nodes: used, edges: [] })).toBe("N1");
  });
});
