import { emptyModel, linesOf, type MermaidModel, type MermaidSpec } from "./model";

const TASK = /^(.+?)\s*:\s*([^,]+?)\s*,\s*(\d{4}-\d{2}-\d{2})\s*,\s*(\d+)d$/;

function readTask(model: MermaidModel, line: string, section: string): boolean {
  const task = TASK.exec(line);
  if (!task?.[1] || !task[2] || !task[3] || !task[4]) return false;
  (model.tables.tasks ?? []).push({
    section,
    name: task[1],
    start: task[3],
    days: task[4],
  });
  return true;
}

export const ganttSpec: MermaidSpec = {
  kind: "gantt",
  label: "ext.mermaid.gantt",
  hasTitle: true,
  tables: [
    {
      key: "tasks",
      label: "ext.mermaid.tasks",
      columns: [
        { key: "section", label: "ext.mermaid.section", width: "100px" },
        { key: "name", label: "ext.mermaid.name" },
        { key: "start", label: "ext.mermaid.start", width: "110px" },
        { key: "days", label: "ext.mermaid.days", kind: "number", width: "60px" },
      ],
      add: { section: "计划", name: "任务", start: "2026-01-01", days: "3" },
    },
  ],
  parse(source) {
    const model = emptyModel(["tasks"]);
    const lines = linesOf(source);
    if (lines[0] !== "gantt") return null;

    let section = "计划";
    for (const line of lines.slice(1)) {
      if (line === "" || line.startsWith("dateFormat") || line.startsWith("axisFormat")) continue;
      if (line.startsWith("todayMarker")) continue;
      const title = /^title\s+(.+)$/.exec(line);
      if (title) {
        model.title = title[1] ?? "";
        continue;
      }
      const sectionLine = /^section\s+(.+)$/.exec(line);
      if (sectionLine?.[1]) {
        section = sectionLine[1];
        continue;
      }
      if (readTask(model, line, section)) continue;
      // after / until 这类相对日期不在这里猜，直接退回源码
      return null;
    }
    return model;
  },
  emit(model) {
    const lines = ["gantt", "  dateFormat YYYY-MM-DD"];
    if (model.title) lines.splice(1, 0, `  title ${model.title}`);
    let section = "";
    let index = 0;
    for (const row of model.tables.tasks ?? []) {
      if (!row.name || !row.start) continue;
      if (row.section !== section) {
        section = row.section ?? "";
        lines.push(`  section ${section}`);
      }
      index += 1;
      lines.push(`  ${row.name} :t${index}, ${row.start}, ${row.days || "1"}d`);
    }
    return lines.join("\n");
  },
};
