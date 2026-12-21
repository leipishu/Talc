import { Show } from "solid-js";
import { t } from "../../../i18n";
import type { CoverImage } from "../../../ipc";
import { Button } from "../../kit/core/Button";
import { Dialog } from "../../kit/overlay/Dialog";
import { BlockedList } from "./ManageParts";
import { useRenameCover } from "./manageState";
import { NO_PRESS } from "./noPress";

/** 重命名封面文件：引用它的文章 frontmatter 会同步替换文件名。 */
export function RenameCoverDialog(props: {
  root: string;
  image: CoverImage;
  onClose: () => void;
  onDone: () => void;
}) {
  const state = useRenameCover(props);
  return (
    <Dialog label={t("covers.renameTitle")} size="sm" style={NO_PRESS} onClose={props.onClose}>
      <header class="sheet__head">
        <h2>{t("covers.renameTitle")}</h2>
      </header>
      <div
        style={{ display: "flex", "flex-direction": "column", gap: "10px", padding: "12px 16px" }}
      >
        <div
          style={{
            "font-size": "var(--fs-meta)",
            color: "var(--text-3)",
            "word-break": "break-all",
          }}
        >
          {props.image.path}
        </div>
        <input
          class="art-new__input"
          aria-label={t("covers.renameTitle")}
          value={state.name()}
          onInput={(event) => state.setName(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !state.busy()) state.confirm();
          }}
        />
        <p style={{ margin: 0, "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
          {t("covers.renameHint")}
        </p>
        <Show when={state.error()}>
          <span style={{ "font-size": "var(--fs-meta)", color: "var(--danger)" }}>
            {state.error()}
          </span>
        </Show>
        <BlockedList blocked={state.blocked()} />
        <div style={{ display: "flex", gap: "8px", "justify-content": "flex-end" }}>
          <Button size="sm" appearance="ghost" onClick={() => props.onClose()}>
            {t("covers.cancel")}
          </Button>
          <Button
            size="sm"
            tone="accent"
            disabled={state.busy() || !state.name().trim()}
            onClick={() => state.confirm()}
          >
            {t("covers.renameApply")}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
