import { emptyModel, linesOf, type MermaidModel, type MermaidSpec, type Row } from "./model";

const RELATION = /^(\S+)\s*(<\|--|\*--|o--|-->|--|\.\.>|\.\.\|>|\.\.)\s*(\S+?)(?:\s*:\s*(.*))?$/;

function ensureClass(model: MermaidModel, name: string): Row {
  const list = model.tables.classes ?? [];
  const found = list.find((row) => row.name === name);
  if (found) return found;
  const row: Row = { name, members: "" };
  list.push(row);
  model.tables.classes = list;
  return row;
}

function readRelation(model: MermaidModel, line: string): boolean {
  const relation = RELATION.exec(line);
  if (!relation?.[1] || !relation[3]) return false;
  ensureClass(model, relation[1]);
  ensureClass(model, relation[3]);
  (model.tables.relations ?? []).push({
    from: relation[1],
    kind: relation[2] ?? "-->",
    to: relation[3],
    label: relation[4] ?? "",
  });
  return true;
}

export const classSpec: MermaidSpec = {
  kind: "class",
  label: "ext.mermaid.class",
  hasTitle: false,
  tables: [
    {
      key: "classes",
      label: "ext.mermaid.classes",
      columns: [
        { key: "name", label: "ext.mermaid.name", width: "110px" },
        { key: "members", label: "ext.mermaid.members", kind: "multiline" },
      ],
      add: { name: "NewClass", members: "+field" },
    },
    {
      key: "relations",
      label: "ext.mermaid.relations",
      columns: [
        {
          key: "from",
          label: "ext.mermaid.from",
          kind: "select",
          width: "110px",
          options: (model) => (model.tables.classes ?? []).map((row) => row.name ?? ""),
        },
        {
          key: "kind",
          label: "ext.mermaid.type",
          kind: "select",
          width: "90px",
          options: () => ["<|--", "*--", "o--", "-->", "--", "..>", "..|>"],
        },
        {
          key: "to",
          label: "ext.mermaid.to",
          kind: "select",
          width: "110px",
          options: (model) => (model.tables.classes ?? []).map((row) => row.name ?? ""),
        },
        { key: "label", label: "ext.mermaid.label" },
      ],
      add: { from: "", kind: "-->", to: "", label: "" },
    },
  ],
  parse(source) {
    const model = emptyModel(["classes", "relations"]);
    const lines = linesOf(source);
    if (lines[0] !== "classDiagram") return null;

    let current: Row | null = null;
    for (const line of lines.slice(1)) {
      if (line === "") continue;
      if (current) {
        if (line === "}") {
          current = null;
          continue;
        }
        current.members = current.members ? `${current.members}\n${line}` : line;
        continue;
      }
      const open = /^class\s+(\S+?)(\s*\{)?$/.exec(line);
      if (open?.[1]) {
        const row = ensureClass(model, open[1]);
        if (open[2]) current = row;
        continue;
      }
      if (readRelation(model, line)) continue;
      return null;
    }
    return model;
  },
  emit(model) {
    const lines = ["classDiagram"];
    for (const row of model.tables.classes ?? []) {
      if (!row.name) continue;
      const members = (row.members ?? "").split("\n").filter((line) => line.trim() !== "");
      if (members.length === 0) {
        lines.push(`  class ${row.name}`);
        continue;
      }
      lines.push(`  class ${row.name} {`);
      for (const member of members) lines.push(`    ${member.trim()}`);
      lines.push("  }");
    }
    for (const row of model.tables.relations ?? []) {
      if (!row.from || !row.to) continue;
      const label = row.label ? ` : ${row.label}` : "";
      lines.push(`  ${row.from} ${row.kind || "-->"} ${row.to}${label}`);
    }
    return lines.join("\n");
  },
};
