import { emptyModel, linesOf, type MermaidSpec } from "./model";

const SLICE = /^"?(.+?)"?\s*:\s*(\d+(?:\.\d+)?)$/;

export const pieSpec: MermaidSpec = {
  kind: "pie",
  label: "ext.mermaid.pie",
  hasTitle: true,
  tables: [
    {
      key: "slices",
      label: "ext.mermaid.slices",
      columns: [
        { key: "label", label: "ext.mermaid.label" },
        { key: "value", label: "ext.mermaid.value", kind: "number", width: "90px" },
      ],
      add: { label: "项目", value: "10" },
    },
  ],
  parse(source) {
    const model = emptyModel(["slices"]);
    const lines = linesOf(source);
    const header = /^pie(?:\s+title\s+(.+))?$/.exec(lines[0] ?? "");
    if (!header) return null;
    if (header[1]) model.title = header[1];

    for (const line of lines.slice(1)) {
      if (line === "") continue;
      const title = /^title\s+(.+)$/.exec(line);
      if (title) {
        model.title = title[1] ?? "";
        continue;
      }
      const slice = SLICE.exec(line);
      if (!slice?.[1]) return null;
      (model.tables.slices ?? []).push({ label: slice[1], value: slice[2] ?? "0" });
    }
    return model;
  },
  emit(model) {
    const lines = [model.title ? `pie title ${model.title}` : "pie"];
    for (const row of model.tables.slices ?? []) {
      if (!row.label) continue;
      lines.push(`  "${row.label}" : ${row.value || "0"}`);
    }
    return lines.join("\n");
  },
};
