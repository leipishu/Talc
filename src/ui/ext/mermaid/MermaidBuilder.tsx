import { For, Show } from "solid-js";
import { rowsOf, type MermaidModel, type MermaidSpec, type Row } from "../../../ext/diagrams";
import { t } from "../../../i18n";
import { RowsTable } from "./RowsTable";

/** 结构化编辑器：标题 + 若干张表。解析与生成都在 `ext/mermaid` 的 spec 里，
 *  这里只负责把模型渲染成表单。 */
export function MermaidBuilder(props: {
  spec: MermaidSpec;
  model: MermaidModel;
  onChange: (model: MermaidModel) => void;
}) {
  const setTitle = (title: string): void => props.onChange({ ...props.model, title });
  const setRows = (key: string, rows: Row[]): void =>
    props.onChange({ ...props.model, tables: { ...props.model.tables, [key]: rows } });

  return (
    <div class="ext-flow">
      <Show when={props.spec.hasTitle}>
        <label class="ext-label">{t("ext.mermaid.title")}</label>
        <input
          class="ext-input ext-flow__title"
          value={props.model.title}
          onInput={(event) => setTitle(event.currentTarget.value)}
        />
      </Show>

      <For each={props.spec.tables}>
        {(table) => (
          <div class="ext-flow__block">
            <div class="ext-flow__head">
              <span>{t(table.label)}</span>
              <button
                class="ext-chip"
                onClick={() =>
                  setRows(table.key, [...rowsOf(props.model, table.key), { ...table.add }])
                }
              >
                {t("ext.mermaid.addRow")}
              </button>
            </div>
            <RowsTable
              table={table}
              model={props.model}
              rows={rowsOf(props.model, table.key)}
              onChange={(rows) => setRows(table.key, rows)}
            />
          </div>
        )}
      </For>
    </div>
  );
}
