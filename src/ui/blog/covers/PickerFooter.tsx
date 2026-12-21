import { Show } from "solid-js";
import { t } from "../../../i18n";
import { Button } from "../../kit/core/Button";
import { Select } from "../../Select";
import type { Selection } from "./pickerState";

interface FooterProps {
  fields: string[];
  field: string;
  onField: (field: string) => void;
  selection: Selection | null;
  error: string;
  busy: boolean;
  onClose: () => void;
  onApply: () => void;
}

function WritePreview(props: { field: string; selection: Selection | null }) {
  const line = () =>
    props.selection && props.field ? `${props.field}: ${props.selection.value}` : "";
  return (
    <>
      <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
        {t("covers.writePreview")}
      </span>
      <code
        style={{
          "font-family": "var(--font-mono)",
          "font-size": "var(--fs-meta)",
          color: "var(--text-1)",
          "word-break": "break-all",
          padding: "3px 8px",
          background: "var(--bg-inset)",
          "border-radius": "var(--r-sm)",
        }}
      >
        {line()}
      </code>
    </>
  );
}

/** 选择器底栏：写回字段、即将写入的那一行、错误与操作按钮。 */
export function PickerFooter(props: FooterProps) {
  return (
    <div
      style={{
        display: "flex",
        "flex-direction": "column",
        gap: "10px",
        padding: "12px 18px 16px",
        "border-top": "0.5px solid var(--stroke)",
      }}
    >
      <div style={{ display: "flex", gap: "10px", "align-items": "center", "flex-wrap": "wrap" }}>
        <Show
          when={props.fields.length > 0}
          fallback={
            <span class="art-hint" style={{ margin: "0" }}>
              {t("covers.noWritableField")}
            </span>
          }
        >
          <div style={{ width: "170px" }}>
            <Select
              value={props.field}
              options={props.fields.map((field) => ({ id: field, label: field }))}
              onChange={props.onField}
              label={t("covers.fieldLabel")}
            />
          </div>
          <WritePreview field={props.field} selection={props.selection} />
        </Show>
      </div>
      <div style={{ display: "flex", gap: "10px", "align-items": "center" }}>
        <Show when={props.error}>
          <span style={{ "font-size": "var(--fs-meta)", color: "var(--danger)" }}>
            {props.error}
          </span>
        </Show>
        <div style={{ "margin-left": "auto", display: "flex", gap: "10px" }}>
          <Button size="md" appearance="ghost" onClick={() => props.onClose()}>
            {t("covers.cancel")}
          </Button>
          <Button
            size="md"
            tone="accent"
            disabled={props.busy || !props.selection || !props.field}
            onClick={() => props.onApply()}
          >
            {t("covers.apply")}
          </Button>
        </div>
      </div>
    </div>
  );
}
