import { emptyModel, linesOf, type MermaidModel, type MermaidSpec } from "./model";

const TRANSITION = /^(.+?)\s*-->\s*(.+?)(?:\s*:\s*(.*))?$/;

function states(model: MermaidModel): string[] {
  const found = new Set<string>(["*"]);
  for (const row of model.tables.transitions ?? []) {
    if (row.from) found.add(row.from);
    if (row.to) found.add(row.to);
  }
  return [...found];
}

export const stateSpec: MermaidSpec = {
  kind: "state",
  label: "ext.mermaid.state",
  hasTitle: false,
  tables: [
    {
      key: "transitions",
      label: "ext.mermaid.transitions",
      columns: [
        {
          key: "from",
          label: "ext.mermaid.from",
          kind: "select",
          width: "120px",
          options: states,
        },
        {
          key: "to",
          label: "ext.mermaid.to",
          kind: "select",
          width: "120px",
          options: states,
        },
        { key: "label", label: "ext.mermaid.label" },
      ],
      add: { from: "*", to: "状态", label: "" },
    },
  ],
  parse(source) {
    const model = emptyModel(["transitions"]);
    const lines = linesOf(source);
    if (!lines[0]?.startsWith("stateDiagram")) return null;

    for (const line of lines.slice(1)) {
      if (line === "" || line.startsWith("direction ")) continue;
      const transition = TRANSITION.exec(line);
      if (!transition?.[1] || !transition[2]) return null;
      const from = transition[1] === "[*]" ? "*" : transition[1];
      const to = transition[2] === "[*]" ? "*" : transition[2];
      (model.tables.transitions ?? []).push({ from, to, label: transition[3] ?? "" });
    }
    return model;
  },
  emit(model) {
    const lines = ["stateDiagram-v2"];
    for (const row of model.tables.transitions ?? []) {
      if (!row.from || !row.to) continue;
      const from = row.from === "*" ? "[*]" : row.from;
      const to = row.to === "*" ? "[*]" : row.to;
      const label = row.label ? ` : ${row.label}` : "";
      lines.push(`  ${from} --> ${to}${label}`);
    }
    return lines.join("\n");
  },
};
