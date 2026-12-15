import { Show, createSignal } from "solid-js";
import { closeExport, target } from "../../app/export/state";
import {
  FORMATS,
  PAPERS,
  THEMES,
  baseOptions,
  runExport,
  type FormatId,
} from "../../app/export/run";
import { t } from "../../i18n";
import { isDesktop } from "../../ipc";
import type { ExportOptions } from "../../ipc/export";
import { Button } from "../kit/core/Button";
import { Field } from "../kit/core/Field";
import { Input } from "../kit/core/Input";
import { Segmented } from "../kit/core/Segmented";
import { Toggle } from "../kit/core/Toggle";
import { Dialog } from "../kit/overlay/Dialog";

type Patch = (next: Partial<ExportOptions>) => void;

/** 格式。四种并排，默认落在 Word 上——"要一份能发出去的文档"是最常见的诉求。 */
function FormatPicker(props: { value: FormatId; onPick: (id: FormatId) => void }) {
  return (
    <Field label={t("export.section.format")}>
      <Segmented
        value={props.value}
        options={FORMATS.map((item) => ({ id: item.id, label: t(item.label) }))}
        onPick={props.onPick}
        label={t("export.section.format")}
      />
    </Field>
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

/** Word / PDF 共用的版式：纸张、页边距、字号缩放、页码。 */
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
      <Field label={t("export.scale")}>
        <Input
          value={String(props.options.scale)}
          onInput={(value) => {
            const next = number(value, 0.85, 1.25);
            if (next !== null) props.patch({ scale: next });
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

/** 选项区：格式永远在第一行，其余按格式出现。 */
function OptionsBody(props: {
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
        <Field label={t("export.toc")} hint={t("export.tocHint")}>
          <Toggle
            on={props.options.toc}
            onChange={(toc) => props.patch({ toc })}
            label={t("export.toc")}
          />
        </Field>
      </Show>

      <p class="imgd__note">{t("export.targetHint", { ext: ext() })}</p>
      <Show when={!isDesktop}>
        <p class="imgd__note">{t("export.desktopOnly")}</p>
      </Show>
    </div>
  );
}

/** 导出弹窗。
 *
 *  默认值都往"点一下就能用"上靠：同目录、同名、换扩展名，不做二次确认。
 *  深色主题只对 HTML 生效——Word/PDF 固定打印主题，否则打印出来是黑纸。 */
export function ExportDialog() {
  const [format, setFormat] = createSignal<FormatId>("docx");
  const [options, setOptions] = createSignal<ExportOptions>(baseOptions());
  const [busy, setBusy] = createSignal(false);

  const patch: Patch = (next) => setOptions((current) => ({ ...current, ...next }));

  const submit = async (): Promise<void> => {
    const current = target();
    if (!current || busy()) return;
    setBusy(true);
    try {
      await runExport(current, format(), options());
    } finally {
      setBusy(false);
    }
  };

  return (
    <Show when={target()}>
      <Dialog label={t("export.title")} size="sm" class="sheet__panel" onClose={closeExport}>
        <header class="sheet__head">
          <h2>{t("export.title")}</h2>
          <p class="imgd__note" title={target()?.path}>
            {target()?.title}
          </p>
        </header>

        <div class="sheet__body">
          <OptionsBody format={format()} options={options()} patch={patch} onPick={setFormat} />
        </div>

        <footer class="ui-dialog__foot">
          <Button appearance="ghost" onClick={closeExport}>
            {t("export.cancel")}
          </Button>
          <Button tone="accent" disabled={busy() || !isDesktop} onClick={() => void submit()}>
            {busy() ? t("export.running") : t("export.run")}
          </Button>
        </footer>
      </Dialog>
    </Show>
  );
}
