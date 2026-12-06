import { describe, expect, it } from "vitest";
import { classSpec } from "./classDiagram";
import { ganttSpec } from "./gantt";
import { pieSpec } from "./pie";
import { sequenceSpec } from "./sequence";
import { stateSpec } from "./state";

describe("sequence", () => {
  const source = [
    "sequenceDiagram",
    "  participant A as 用户",
    "  participant B",
    "  A->>B: 请求",
    "  B-->>A: 响应",
  ].join("\n");

  it("解析参与者与消息，虚线保留", () => {
    const model = sequenceSpec.parse(source);
    expect(model?.tables.participants).toEqual([
      { id: "A", label: "用户" },
      { id: "B", label: "B" },
    ]);
    expect(model?.tables.messages).toEqual([
      { from: "A", to: "B", text: "请求", style: "实线" },
      { from: "B", to: "A", text: "响应", style: "虚线" },
    ]);
  });

  it("往返结构不变", () => {
    const model = sequenceSpec.parse(source);
    expect(model).not.toBeNull();
    if (!model) return;
    expect(sequenceSpec.parse(sequenceSpec.emit(model))).toEqual(model);
  });

  it("不认识的语法退回源码", () => {
    expect(sequenceSpec.parse("sequenceDiagram\n  loop 每天\n  A->>B: x")).toBeNull();
  });
});

describe("class", () => {
  const source = [
    "classDiagram",
    "  class Note {",
    "    +String title",
    "    +save()",
    "  }",
    "  Note <|-- Todo : extends",
  ].join("\n");

  it("解析成员与关系", () => {
    const model = classSpec.parse(source);
    expect(model?.tables.classes?.[0]).toEqual({ name: "Note", members: "+String title\n+save()" });
    expect(model?.tables.relations?.[0]).toMatchObject({ from: "Note", to: "Todo", kind: "<|--" });
  });

  it("往返结构不变", () => {
    const model = classSpec.parse(source);
    if (!model) return;
    expect(classSpec.parse(classSpec.emit(model))).toEqual(model);
  });
});

describe("state", () => {
  const source = [
    "stateDiagram-v2",
    "  [*] --> 草稿",
    "  草稿 --> 已发布 : 发布",
    "  已发布 --> [*]",
  ].join("\n");

  it("起止节点用 * 表示", () => {
    const model = stateSpec.parse(source);
    expect(model?.tables.transitions?.[0]).toEqual({ from: "*", to: "草稿", label: "" });
    expect(model?.tables.transitions?.[2]).toEqual({ from: "已发布", to: "*", label: "" });
  });

  it("往返结构不变", () => {
    const model = stateSpec.parse(source);
    if (!model) return;
    expect(stateSpec.parse(stateSpec.emit(model))).toEqual(model);
  });
});

describe("gantt", () => {
  const source = [
    "gantt",
    "  title 计划",
    "  dateFormat YYYY-MM-DD",
    "  section 写作",
    "  初稿 :a1, 2026-01-01, 7d",
    "  修订 :a2, 2026-01-08, 3d",
  ].join("\n");

  it("解析标题、分组与任务", () => {
    const model = ganttSpec.parse(source);
    expect(model?.title).toBe("计划");
    expect(model?.tables.tasks).toEqual([
      { section: "写作", name: "初稿", start: "2026-01-01", days: "7" },
      { section: "写作", name: "修订", start: "2026-01-08", days: "3" },
    ]);
  });

  it("往返后仍能解析（任务 id 会重排）", () => {
    const model = ganttSpec.parse(source);
    if (!model) return;
    expect(ganttSpec.parse(ganttSpec.emit(model))).toEqual(model);
  });

  it("相对日期退回源码", () => {
    expect(ganttSpec.parse("gantt\n  dateFormat YYYY-MM-DD\n  A :a1, after b1, 2d")).toBeNull();
  });
});

describe("pie", () => {
  it("解析标题与扇区，往返不变", () => {
    const source = 'pie title 时间\n  "写作" : 60\n  "阅读" : 40';
    const model = pieSpec.parse(source);
    expect(model?.title).toBe("时间");
    expect(model?.tables.slices).toEqual([
      { label: "写作", value: "60" },
      { label: "阅读", value: "40" },
    ]);
    if (!model) return;
    expect(pieSpec.parse(pieSpec.emit(model))).toEqual(model);
  });
});
