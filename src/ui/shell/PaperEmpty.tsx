import { Show } from "solid-js";
import { useMode } from "../../app/modes/context";
import { paneTab, paneText } from "../../app/modes/store";
import type { Pane } from "../../app/modes/types";
import { t } from "../../i18n";
import type { ModeId } from "../../app/modes/types";

const HINT: Record<ModeId, string> = {
  blog: t("paper.hintBlog"),
  notes: t("paper.hintNotes"),
  simple: t("paper.hintSimple"),
};

/** 空纸上的唯一一句提示。有内容就消失，不占位、不拦点击。 */
export function PaperEmpty(props: { pane?: Pane }) {
  const ctx = useMode();
  const empty = () =>
    !paneTab(ctx.id, props.pane ?? "main") && paneText(ctx.id, props.pane ?? "main").trim() === "";
  return (
    <Show when={empty()}>
      <div class="paper__empty">{HINT[ctx.id]}</div>
    </Show>
  );
}
