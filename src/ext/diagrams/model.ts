import type { MessageKey } from "../../i18n";

/** 图表的结构化模型：所有类型都归一成「一个标题 + 若干张表」。
 *  解析失败返回 null，调用方退回源码编辑——绝不猜着改用户的图。 */

export type DiagramKind = "flowchart" | "sequence" | "class" | "state" | "gantt" | "pie" | "other";

export type Row = Record<string, string>;
export type RowMap = Record<string, Row[]>;

export interface MermaidModel {
  title: string;
  tables: RowMap;
}

export interface ColumnSpec {
  key: string;
  label: MessageKey;
  kind?: "text" | "number" | "select" | "multiline";
  width?: string;
  /** 下拉选项随模型变化（例如参与者列表） */
  options?: (model: MermaidModel) => string[];
}

export interface TableSpec {
  key: string;
  label: MessageKey;
  columns: ColumnSpec[];
  add: Row;
}

export interface MermaidSpec {
  kind: DiagramKind;
  label: MessageKey;
  hasTitle: boolean;
  tables: TableSpec[];
  parse: (source: string) => MermaidModel | null;
  emit: (model: MermaidModel) => string;
}

export function diagramKind(source: string): DiagramKind {
  const first =
    source
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line !== "" && !line.startsWith("%%")) ?? "";
  if (/^(flowchart|graph)\b/.test(first)) return "flowchart";
  if (first.startsWith("sequenceDiagram")) return "sequence";
  if (first.startsWith("classDiagram")) return "class";
  if (first.startsWith("stateDiagram")) return "state";
  if (first.startsWith("gantt")) return "gantt";
  if (first.startsWith("pie")) return "pie";
  return "other";
}

export function rowsOf(model: MermaidModel, key: string): Row[] {
  return model.tables[key] ?? [];
}

export function linesOf(source: string): string[] {
  return source
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim());
}

export function emptyModel(tables: string[]): MermaidModel {
  const model: MermaidModel = { title: "", tables: {} };
  for (const key of tables) model.tables[key] = [];
  return model;
}
