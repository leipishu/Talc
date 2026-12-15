import { For, Show, type Component } from "solid-js";
import { Dynamic } from "solid-js/web";
import { t } from "../../i18n";
import { isDesktop } from "../../ipc";
import type { ExportOptions } from "../../ipc/export";
import { FORMATS, PAPERS, THEMES, type FormatId } from "../../app/export/run";
import { Field } from "../kit/core/Field";
import { Input } from "../kit/core/Input";
import { Segmented } from "../kit/core/Segmented";
import { Toggle } from "../kit/core/Toggle";
import { IconFormatHtml, IconFormatMd, IconFormatPdf, IconFormatWord } from "./icon";

export type Patch = (next: Partial<ExportOptions>) => void;

const FORMAT_ICONS: Record<FormatId, Component<{ size?: number }>> = {
  md: IconFormatMd,
  html: IconFormatHtml,
  docx: IconFormatWord,
  pdf: IconFormatPdf,
};

/** 格式：四枚方形按钮，图标在上、类型在下。 */
function FormatPicker(props: { value: FormatId; onPick: (id: FormatId) => void }) {
  return (
    <div class="is-export-field">
      <span class="is-export-label">{t("export.section.format")}</span>
      <div class="is-export-formats" role="group" aria-label={t("export.section.format")}>
        <For each={FORMATS}>
          {(item) => (
            <button
              type="button"
              class="ui-hit is-export-format"
              classList={{ "is-on": props.value === item.id }}
              aria-pressed={props.value === item.id}
              title={t(item.label)}
              onClick={() => props.onPick(item.id)}
            >
              <span class="is-export-format__icon">
                <Dynamic component={FORMAT_ICONS[item.id]} size={26} />
              </span>
              <span class="is-export-format__label">{t(item.label)}</span>
            </button>
          )}
        </For>
      </div>
    </div>
  );
}

/** HTML 专属：主题只对它生效，深色导出成黑纸的事不会发生在 Word/PDF 上。 */
function HtmlFields(props: { options: ExportOptions; patch: Patch }) {
  return (
    <>
      <Field label={t("export.theme")} hint={t("export.themeHint")}>
        <Segmented
          value={props.options.theme}
          options={THEMES.map((item) => ({ id: item.id, label: t(item.label) }))}
          onPick={(theme) => props.patch({ theme })}
          size="sm"
        />
      </Field>
      <Field label={t("export.embedImages")} hint={t("export.embedImagesHint")}>
        <Toggle
          on={props.options.embedImages}
          onChange={(embedImages) => props.patch({ embedImages })}
          label={t("export.embedImages")}
        />
      </Field>
    </>
  );
}

const LINE_HEIGHTS = [
  { id: "0.9", label: "export.lineHeight.tight" },
  { id: "1", label: "export.lineHeight.normal" },
  { id: "1.15", label: "export.lineHeight.loose" },
] as const;

const IMAGE_WIDTHS = [
  { id: "60", label: "60%" },
  { id: "80", label: "80%" },
  { id: "100", label: "100%" },
] as const;

function nearestId(value: number, list: readonly { id: string }[]): string {
  let best = list[0]?.id ?? "";
  let gap = Number.POSITIVE_INFINITY;
  for (const item of list) {
    const diff = Math.abs(Number(item.id) - value);
    if (diff < gap) {
      gap = diff;
      best = item.id;
    }
  }
  return best;
}

/** 所有非 Markdown 格式共用的排版项。 */
function CommonFields(props: { options: ExportOptions; patch: Patch }) {
  const number = (value: string, min: number, max: number): number | null => {
    const next = Number(value);
    return Number.isFinite(next) && next >= min && next <= max ? next : null;
  };
  return (
    <>
      <Field label={t("export.scale")}>
        <Input
          value={String(props.options.scale)}
          onInput={(value) => {
            const next = number(value, 0.85, 1.25);
            if (next !== null) props.patch({ scale: next });
          }}
        />
      </Field>
      <Field label={t("export.lineHeight")} hint={t("export.lineHeightHint")}>
        <Segmented
          value={nearestId(props.options.lineHeight, LINE_HEIGHTS)}
          options={LINE_HEIGHTS.map((item) => ({ id: item.id, label: t(item.label) }))}
          onPick={(id) => props.patch({ lineHeight: Number(id) })}
          size="sm"
        />
      </Field>
      <Field label={t("export.imageWidth")} hint={t("export.imageWidthHint")}>
        <Segmented
          value={nearestId(props.options.imageWidth, IMAGE_WIDTHS)}
          options={IMAGE_WIDTHS.map((item) => ({ id: item.id, label: item.label }))}
          onPick={(id) => props.patch({ imageWidth: Number(id) })}
          size="sm"
        />
      </Field>
      <Field label={t("export.highlightCode")} hint={t("export.highlightCodeHint")}>
        <Toggle
          on={props.options.highlightCode}
          onChange={(highlightCode) => props.patch({ highlightCode })}
          label={t("export.highlightCode")}
        />
      </Field>
      <Field label={t("export.toc")} hint={t("export.tocHint")}>
        <Toggle
          on={props.options.toc}
          onChange={(toc) => props.patch({ toc })}
          label={t("export.toc")}
        />
      </Field>
    </>
  );
}

/** Word / PDF 共用的版式：纸张、页边距、页码。 */
function PageFields(props: { options: ExportOptions; patch: Patch; pageNumbers: boolean }) {
  const number = (value: string, min: number, max: number): number | null => {
    const next = Number(value);
    return Number.isFinite(next) && next >= min && next <= max ? next : null;
  };
  return (
    <>
      <Field label={t("export.paper")}>
        <Segmented
          value={props.options.paper}
          options={PAPERS.map((item) => ({ id: item.id, label: t(item.label) }))}
          onPick={(paper) => props.patch({ paper })}
          size="sm"
        />
      </Field>
      <Field label={t("export.margin")}>
        <Input
          value={String(props.options.marginMm)}
          onInput={(value) => {
            const next = number(value, 5, 60);
            if (next !== null) props.patch({ marginMm: next });
          }}
        />
      </Field>
      <Show when={props.pageNumbers}>
        <Field label={t("export.pageNumbers")}>
          <Toggle
            on={props.options.pageNumbers}
            onChange={(pageNumbers) => props.patch({ pageNumbers })}
            label={t("export.pageNumbers")}
          />
        </Field>
      </Show>
    </>
  );
}

/** 右侧选项区：格式在最上面，其余按格式出现。 */
export function ExportOptionsBody(props: {
  format: FormatId;
  options: ExportOptions;
  patch: Patch;
  onPick: (id: FormatId) => void;
}) {
  const ext = (): string => FORMATS.find((item) => item.id === props.format)?.ext ?? "";
  const page = (): boolean => props.format === "docx" || props.format === "pdf";
  return (
    <div class="sheet__rows">
      <FormatPicker value={props.format} onPick={props.onPick} />

      <Show when={props.format === "md"}>
        <p class="imgd__note">{t("export.mdNote")}</p>
      </Show>
      <Show when={props.format === "html"}>
        <HtmlFields options={props.options} patch={props.patch} />
      </Show>
      <Show when={page()}>
        <PageFields
          options={props.options}
          patch={props.patch}
          pageNumbers={props.format === "docx"}
        />
      </Show>
      <Show when={props.format !== "md"}>
        <CommonFields options={props.options} patch={props.patch} />
      </Show>

      <p class="imgd__note">{t("export.targetHint", { ext: ext() })}</p>
      <Show when={!isDesktop}>
        <p class="imgd__note">{t("export.desktopOnly")}</p>
      </Show>
    </div>
  );
}
