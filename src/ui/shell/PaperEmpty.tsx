import { Show } from "solid-js";
import { useMode } from "../../app/modes/context";
import { t } from "../../i18n";
import type { ModeId } from "../../app/modes/types";

const HINT: Record<ModeId, string> = {
  blog: t("paper.hintBlog"),
  notes: t("paper.hintNotes"),
  simple: t("paper.hintSimple"),
};

/** 空纸上的唯一一句提示。有内容就消失，不占位、不拦点击。 */
export function PaperEmpty() {
  const ctx = useMode();
  return (
    <Show when={!ctx.session.docPath && ctx.session.text.trim() === ""}>
      <div class="paper__empty">{HINT[ctx.id]}</div>
    </Show>
  );
}
