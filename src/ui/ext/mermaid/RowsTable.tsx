import { For, Show } from "solid-js";
import type { ColumnSpec, MermaidModel, Row, TableSpec } from "../../../ext/diagrams";
import { t } from "../../../i18n";

function Cell(props: {
  column: ColumnSpec;
  model: MermaidModel;
  value: string;
  onChange: (value: string) => void;
}) {
  if (props.column.kind === "select") {
    const options = () => props.column.options?.(props.model) ?? [];
    return (
      <select
        class="ext-select"
        value={props.value}
        onChange={(event) => props.onChange(event.currentTarget.value)}
      >
        <For each={options()}>{(item) => <option value={item}>{item}</option>}</For>
        <Show when={props.value !== "" && !options().includes(props.value)}>
          <option value={props.value}>{props.value}</option>
        </Show>
      </select>
    );
  }
  if (props.column.kind === "multiline") {
    return (
      <textarea
        class="ext-input ext-textarea"
        rows={2}
        placeholder={t(props.column.label)}
        value={props.value}
        onInput={(event) => props.onChange(event.currentTarget.value)}
      />
    );
  }
  return (
    <input
      class="ext-input"
      type={props.column.kind === "number" ? "number" : "text"}
      placeholder={t(props.column.label)}
      value={props.value}
      onInput={(event) => props.onChange(event.currentTarget.value)}
    />
  );
}

/** 通用行编辑器：每张表按列定义渲染输入框 / 下拉框 / 数字框。
 *  宽度用 grid 模板控制，窄列放 id、宽列放标签。 */
export function RowsTable(props: {
  table: TableSpec;
  model: MermaidModel;
  rows: Row[];
  onChange: (rows: Row[]) => void;
}) {
  const template = () => `${props.table.columns.map((col) => col.width ?? "1fr").join(" ")} 24px`;

  const update = (index: number, key: string, value: string): void => {
    props.onChange(props.rows.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
  };

  const remove = (index: number): void => {
    props.onChange(props.rows.filter((_, i) => i !== index));
  };

  return (
    <div class="ext-table">
      <For each={props.rows}>
        {(row, index) => (
          <div class="ext-table__row" style={{ "grid-template-columns": template() }}>
            <For each={props.table.columns}>
              {(column) => (
                <Cell
                  column={column}
                  model={props.model}
                  value={row[column.key] ?? ""}
                  onChange={(value) => update(index(), column.key, value)}
                />
              )}
            </For>
            <button class="ext-x" title={t("ext.canvas.delete")} onClick={() => remove(index())}>
              ×
            </button>
          </div>
        )}
      </For>
    </div>
  );
}
