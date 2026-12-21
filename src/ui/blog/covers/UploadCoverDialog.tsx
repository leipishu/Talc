import { Show } from "solid-js";
import { t } from "../../../i18n";
import type { CoverIndex } from "../../../ipc";
import { Button } from "../../kit/core/Button";
import { Dialog } from "../../kit/overlay/Dialog";
import { Select } from "../../Select";
import { useUploadCover } from "./uploadState";
import { NO_PRESS } from "./noPress";

/** 上传封面：选一个封面文件夹，把本地图片复制进去（可多选），重名自动加序号。 */
export function UploadCoverDialog(props: {
  root: string;
  index: CoverIndex;
  onClose: () => void;
  onDone: () => void;
}) {
  const state = useUploadCover(props);
  return (
    <Dialog label={t("covers.uploadTitle")} size="md" style={NO_PRESS} onClose={props.onClose}>
      <header class="sheet__head">
        <h2>{t("covers.uploadTitle")}</h2>
      </header>
      <div
        style={{
          display: "flex",
          "flex-direction": "column",
          gap: "12px",
          padding: "14px 18px 18px",
        }}
      >
        <Select
          value={state.folder()}
          options={state.options()}
          onChange={state.setFolder}
          label={t("covers.uploadFolder")}
        />
        <p class="art-hint" style={{ margin: "0" }}>
          {t("covers.uploadHint")}
        </p>
        <div style={{ display: "flex", gap: "10px", "align-items": "center" }}>
          <Show when={state.error()}>
            <span style={{ "font-size": "var(--fs-meta)", color: "var(--danger)" }}>
              {state.error()}
            </span>
          </Show>
          <Show when={state.done() > 0}>
            <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-2)" }}>
              {t("covers.uploadDone", { count: state.done() })}
            </span>
          </Show>
          <div style={{ "margin-left": "auto", display: "flex", gap: "10px" }}>
            <Button size="md" appearance="ghost" onClick={() => props.onClose()}>
              {t("covers.close")}
            </Button>
            <Button
              size="md"
              tone="accent"
              disabled={state.busy() || !state.folder()}
              onClick={() => void state.choose()}
            >
              {state.busy() ? t("covers.uploading") : t("covers.uploadPick")}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
