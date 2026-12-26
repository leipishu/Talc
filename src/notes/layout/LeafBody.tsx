import { Show } from "solid-js";
import { t } from "../../i18n";
import { IconChevron } from "../../ui/icons";
import { Splitter } from "../../ui/shell/Splitter";
import { useWidth } from "../../ui/shell/useWidth";
import { FormatBar } from "../../editor/kit/FormatBar";
import { Preview } from "../../preview/Preview";
import { NoteImage } from "../editor/NoteImage";
import { NotesEditor } from "../editor/NotesEditor";
import { viewOf } from "../editor/cache";
import { setWorkspace, workspace } from "../store/workspace";
import { tabName } from "../tabs/name";
import type { NotesTab } from "../store/types";

/** 叶子的正文：格式栏（直观模式）+ 编辑区 + 源码预览（源码模式）。
 *
 *  单独成块是有原因的：它把编辑器与 markdown 渲染一起拖进来，体量是外壳的
 *  五六倍。入口静默加载它，等于进入笔记模式先等 300KB。这里按需加载之后，
 *  外壳先画出来，编辑器块随后到货（通常已经被预取命中）。 */
/** 源码模式的预览栏：展开时带分隔条与内置预览，收起时只剩展开按钮。 */
function SourcePreview(props: {
  leafId: string;
  tab: () => NotesTab | undefined;
  stacked: () => boolean;
  size: () => number;
  resize: (next: number) => void;
}) {
  return (
    <Show
      when={workspace.preview.open}
      fallback={
        <button
          class="preview-restore"
          title={t("preview.expand")}
          aria-label={t("preview.expand")}
          onClick={() => setWorkspace("preview", "open", true)}
        >
          <IconChevron size={12} />
        </button>
      }
    >
      <Splitter
        axis={props.stacked() ? "y" : "x"}
        invert
        size={props.size}
        reset={props.stacked() ? 260 : 380}
        onResize={props.resize}
      />
      <Preview
        text={() => props.tab()?.text ?? ""}
        mode="notes"
        title={tabName(props.tab()?.path ?? null)}
        path={() => props.tab()?.path ?? ""}
        meta={false}
        open={() => true}
        size={props.size}
        stacked={props.stacked}
        onCollapse={() => setWorkspace("preview", "open", false)}
        view={() => viewOf(props.leafId)}
      />
    </Show>
  );
}

export function LeafBody(props: { leafId: string; tabId: string }) {
  let host: HTMLDivElement | undefined;
  const width = useWidth(() => host);
  const tab = () => workspace.tabs[props.tabId];
  const mode = () => tab()?.mode ?? "wysiwyg";
  // 和博客同一组阈值：够宽并排，窄了改上下
  const stacked = () => width() < 900 || width() - workspace.preview.width < 520;
  const size = () => (stacked() ? workspace.preview.height : workspace.preview.width);
  const resize = (next: number): void => {
    setWorkspace("preview", stacked() ? "height" : "width", next);
  };

  return (
    <div class="nleaf__body" ref={host}>
      <Show when={tab()?.kind !== "image" && mode() === "wysiwyg"}>
        <FormatBar view={() => viewOf(props.leafId)} mode="notes" />
      </Show>

      <div class="nleaf__main" classList={{ "is-stacked": stacked() }}>
        <div class="nleaf__edit">
          <Show
            when={tab()?.kind === "image"}
            fallback={<NotesEditor leafId={props.leafId} tabId={props.tabId} />}
          >
            <NoteImage path={tab()?.path ?? ""} />
          </Show>
        </div>

        <Show when={tab()?.kind !== "image" && mode() === "source"}>
          <SourcePreview
            leafId={props.leafId}
            tab={tab}
            stacked={stacked}
            size={size}
            resize={resize}
          />
        </Show>
      </div>
    </div>
  );
}
