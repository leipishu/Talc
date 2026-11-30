import { Show } from "solid-js";
import { useMode } from "../../app/modes/context";
import type { ModeId } from "../../app/modes/types";

const HINT: Record<ModeId, string> = {
  blog: "从左侧选一篇文章，或按 Ctrl+O 打开文件",
  notes: "从左侧选一篇笔记，或按 Ctrl+O 打开文件",
  simple: "按 Ctrl+O 打开一个文件，或直接开始写",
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
