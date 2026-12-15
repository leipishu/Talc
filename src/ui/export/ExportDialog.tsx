import { Show, createSignal } from "solid-js";
import { closeExport, target } from "../../app/export/state";
import { baseOptions, runExport, type FormatId } from "../../app/export/run";
import { t } from "../../i18n";
import { isDesktop } from "../../ipc";
import type { ExportOptions } from "../../ipc/export";
import { Button } from "../kit/core/Button";
import { Dialog } from "../kit/overlay/Dialog";
import { ExportOptionsBody, type Patch } from "./ExportOptions";
import { ExportPreview } from "./ExportPreview";

/** 导出弹窗：左侧实时预览，右侧选项。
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
      {(current) => (
        <Dialog label={t("export.title")} size="wide" class="is-export-panel" onClose={closeExport}>
          <header class="sheet__head">
            <h2>{t("export.title")}</h2>
            <p class="imgd__note" title={current().path}>
              {current().title}
            </p>
          </header>

          <div class="is-export-body">
            <ExportPreview target={current()} format={format()} options={options()} />
            <aside class="is-export-options">
              <ExportOptionsBody
                format={format()}
                options={options()}
                patch={patch}
                onPick={setFormat}
              />
            </aside>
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
      )}
    </Show>
  );
}
