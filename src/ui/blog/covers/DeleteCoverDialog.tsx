import { For, Show } from "solid-js";
import { t } from "../../../i18n";
import type { CoverImage, CoverIndex } from "../../../ipc";
import { Button } from "../../kit/core/Button";
import { Dialog } from "../../kit/overlay/Dialog";
import { CoverThumb } from "./CoverThumb";
import { repoSrc } from "./coverDisplay";
import { BlockedList } from "./ManageParts";
import { useDeleteCover } from "./manageState";
import { NO_PRESS } from "./noPress";

function DeleteSummary(props: { image: CoverImage; titles: string[] }) {
  const used = () => props.image.used_by.length;
  return (
    <>
      <div style={{ width: "140px" }}>
        <CoverThumb
          src={repoSrc(props.image.path)}
          alt={props.image.name}
          label={t("covers.previewFailed")}
          radius="var(--r-sm)"
        />
      </div>
      <div
        style={{
          "font-size": "var(--fs-meta)",
          color: "var(--text-1)",
          "word-break": "break-all",
          "font-family": "var(--font-mono)",
        }}
      >
        {props.image.path}
      </div>
      <p style={{ margin: 0, "font-size": "var(--fs-ui)", color: "var(--text-1)" }}>
        {used() > 0 ? t("covers.deleteUsed", { count: used() }) : t("covers.deleteConfirm")}
      </p>
      <Show when={used() > 0}>
        <ul
          style={{
            margin: 0,
            padding: "0 0 0 18px",
            "font-size": "var(--fs-meta)",
            color: "var(--text-2)",
          }}
        >
          <For each={props.titles}>{(title) => <li>{title}</li>}</For>
          <Show when={used() > 5}>
            <li>+{used() - 5}</li>
          </Show>
        </ul>
      </Show>
      <p style={{ margin: 0, "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
        {t("covers.deleteHint")}
      </p>
    </>
  );
}

/** 删除封面文件：被文章使用时列出受影响文章，确认后把这些文章的封面字段留空。 */
export function DeleteCoverDialog(props: {
  root: string;
  index: CoverIndex;
  image: CoverImage;
  onClose: () => void;
  onDone: () => void;
}) {
  const state = useDeleteCover(props);
  return (
    <Dialog label={t("covers.deleteTitle")} size="sm" style={NO_PRESS} onClose={props.onClose}>
      <header class="sheet__head">
        <h2>{t("covers.deleteTitle")}</h2>
      </header>
      <div
        style={{ display: "flex", "flex-direction": "column", gap: "10px", padding: "12px 16px" }}
      >
        <DeleteSummary image={props.image} titles={state.titles()} />
        <Show when={state.error()}>
          <span style={{ "font-size": "var(--fs-meta)", color: "var(--danger)" }}>
            {state.error()}
          </span>
        </Show>
        <BlockedList blocked={state.blocked()} />
        <div style={{ display: "flex", gap: "10px", "justify-content": "flex-end" }}>
          <Button size="md" appearance="ghost" onClick={() => props.onClose()}>
            {t("covers.cancel")}
          </Button>
          <Button size="md" tone="danger" disabled={state.busy()} onClick={() => state.confirm()}>
            {t("covers.deleteApply")}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
