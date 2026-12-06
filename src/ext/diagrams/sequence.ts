import { emptyModel, linesOf, type MermaidModel, type MermaidSpec, type Row } from "./model";

const DECL = /^(?:participant|actor)\s+(\S+)(?:\s+as\s+(.+))?$/;
const MESSAGE = /^(\S+?)\s*(-->>|->>|-->|->)\s*(\S+?)\s*:\s*(.*)$/;

function participantIds(model: MermaidModel): string[] {
  return (model.tables.participants ?? []).map((row) => row.id ?? "").filter(Boolean);
}

function ensure(model: MermaidModel, id: string): void {
  const list = model.tables.participants ?? [];
  if (list.some((row) => row.id === id)) return;
  list.push({ id, label: id });
  model.tables.participants = list;
}

function readDecl(model: MermaidModel, line: string): boolean {
  const decl = DECL.exec(line);
  if (!decl?.[1]) return false;
  ensure(model, decl[1]);
  const row = (model.tables.participants ?? []).find((item) => item.id === decl[1]);
  if (row && decl[2]) row.label = decl[2];
  return true;
}

function readMessage(model: MermaidModel, line: string): boolean {
  const message = MESSAGE.exec(line);
  if (!message?.[1] || !message[3]) return false;
  ensure(model, message[1]);
  ensure(model, message[3]);
  (model.tables.messages ?? []).push({
    from: message[1],
    to: message[3],
    text: message[4] ?? "",
    style: (message[2] ?? "").includes("--") ? "虚线" : "实线",
  });
  return true;
}

export const sequenceSpec: MermaidSpec = {
  kind: "sequence",
  label: "ext.mermaid.sequence",
  hasTitle: true,
  tables: [
    {
      key: "participants",
      label: "ext.mermaid.participants",
      columns: [
        { key: "id", label: "ext.mermaid.id", width: "90px" },
        { key: "label", label: "ext.mermaid.name" },
      ],
      add: { id: "X", label: "参与者" },
    },
    {
      key: "messages",
      label: "ext.mermaid.messages",
      columns: [
        {
          key: "from",
          label: "ext.mermaid.from",
          kind: "select",
          width: "100px",
          options: participantIds,
        },
        {
          key: "to",
          label: "ext.mermaid.to",
          kind: "select",
          width: "100px",
          options: participantIds,
        },
        { key: "text", label: "ext.mermaid.label" },
        {
          key: "style",
          label: "ext.mermaid.style",
          kind: "select",
          width: "80px",
          options: () => ["实线", "虚线"],
        },
      ],
      add: { from: "", to: "", text: "", style: "实线" },
    },
  ],
  parse(source) {
    const model = emptyModel(["participants", "messages"]);
    const lines = linesOf(source);
    if (lines[0] !== "sequenceDiagram") return null;

    for (const line of lines.slice(1)) {
      if (line === "" || line === "autonumber") continue;
      const title = /^title\s+(.+)$/.exec(line);
      if (title) {
        model.title = title[1] ?? "";
        continue;
      }
      if (readDecl(model, line)) continue;
      if (readMessage(model, line)) continue;
      return null;
    }
    return model;
  },
  emit(model) {
    const lines = ["sequenceDiagram"];
    if (model.title) lines.push(`  title ${model.title}`);
    for (const row of model.tables.participants ?? []) {
      if (!row.id) continue;
      lines.push(
        row.label && row.label !== row.id
          ? `  participant ${row.id} as ${row.label}`
          : `  participant ${row.id}`,
      );
    }
    for (const row of model.tables.messages ?? []) {
      if (!row.from || !row.to) continue;
      const arrow = row.style === "虚线" ? "-->>" : "->>";
      lines.push(`  ${row.from}${arrow}${row.to}: ${row.text ?? ""}`);
    }
    return lines.join("\n");
  },
};

export type SequenceRow = Row;
