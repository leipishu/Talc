import { Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { Editor } from "../../editor/Editor";
import { useMode } from "../../app/modes/context";
import { closeSplit, sessions, splitWith, tabName } from "../../app/modes/store";
import { t } from "../../i18n";
import { Preview } from "../../preview/Preview";
import { EditorSurface } from "../editor/EditorSurface";
import { IconChevron, IconX } from "../icons";
import { PaperEmpty } from "./PaperEmpty";
import { Splitter } from "./Splitter";
import { TabStrip } from "./TabStrip";
import { draggingTab, dropSide, setDraggingTab, setDropSide, sideAt } from "./tabDrag";
import type { ModeId } from "../../app/modes/types";

/** 副栏：只有编辑器，不重复属性条与格式栏，把宽度留给正文。 */
function SplitPane() {
  const ctx = useMode();
  const bottom = () => ctx.session.splitSide === "bottom";
  const name = () => {
    const tab = sessions[ctx.id].tabs.find((item) => item.id === ctx.session.splitTab);
    return tab ? tabName(tab) : "";
  };

  return (
    <section
      class="pane-split"
      classList={{ "is-bottom": bottom() }}
      style={
        bottom()
          ? { height: `${ctx.session.splitSize}px` }
          : { width: `${ctx.session.splitSize}px` }
      }
    >
      <header class="pane-split__head">
        <span class="pane-split__name">{name()}</span>
        <button class="icon-btn" title={t("split.close")} onClick={() => closeSplit(ctx.id)}>
          <IconX size={10} />
        </button>
      </header>
      <Editor pane="split" />
    </section>
  );
}

function SplitView(props: { max: () => number }) {
  const ctx = useMode();
  const left = () => ctx.session.splitSide === "left";
  const bottom = () => ctx.session.splitSide === "bottom";
  const resize = (size: number) => ctx.patch({ splitSize: size });

  return (
    <div class="panes" classList={{ "is-bottom": bottom() }}>
      <Show when={left()}>
        <SplitPane />
        <Splitter
          axis="x"
          size={() => ctx.session.splitSize}
          max={props.max()}
          onResize={resize}
          reset={420}
        />
      </Show>

      <main class="paper">
        <EditorSurface />
        <PaperEmpty />
      </main>

      <Show when={!left()}>
        <Splitter
          axis={bottom() ? "y" : "x"}
          invert
          size={() => ctx.session.splitSize}
          max={bottom() ? undefined : props.max()}
          onResize={resize}
          reset={bottom() ? 260 : 420}
        />
        <SplitPane />
      </Show>
    </div>
  );
}

/** 源码模式的预览：够宽就放右边，窄了改放下边，很窄时默认收起。 */
function PreviewArea(props: { stacked: () => boolean; max: () => number }) {
  const ctx = useMode();
  const size = () => (props.stacked() ? ctx.session.previewHeight : ctx.session.preview);

  return (
    <Show when={ctx.session.view === "source"}>
      <Show
        when={ctx.session.previewOpen}
        fallback={
          <button
            class="preview-restore"
            title={t("preview.expand")}
            aria-label={t("preview.expand")}
            onClick={() => ctx.patch({ previewOpen: true })}
          >
            <IconChevron size={12} />
          </button>
        }
      >
        <Splitter
          axis={props.stacked() ? "y" : "x"}
          invert
          size={size}
          max={props.stacked() ? undefined : props.max()}
          onResize={(next) =>
            ctx.patch(props.stacked() ? { previewHeight: next } : { preview: next })
          }
          reset={props.stacked() ? 260 : 380}
        />
        <Preview
          size={size}
          stacked={props.stacked}
          onCollapse={() => ctx.patch({ previewOpen: false })}
        />
      </Show>
    </Show>
  );
}

/** 拖标签到编辑区边缘：dragover 时预判落点，drop 时把标签放进副栏。 */
function zoneHandlers(ctx: { id: ModeId }, split: () => boolean) {
  const over = (event: DragEvent) => {
    if (!draggingTab() || split()) return;
    event.preventDefault();
    const side = sideAt(event, (event.currentTarget as HTMLElement).getBoundingClientRect());
    // 只有落在左右/下边缘才接受投放，中间区域如实显示"不能放"
    if (event.dataTransfer) event.dataTransfer.dropEffect = side ? "move" : "none";
    setDropSide(side);
  };
  const leave = (event: DragEvent) => {
    const next = event.relatedTarget as Node | null;
    if (!(event.currentTarget as HTMLElement).contains(next)) setDropSide(null);
  };
  const drop = (event: DragEvent) => {
    const tabId = draggingTab();
    const side = dropSide();
    setDropSide(null);
    setDraggingTab(null);
    if (!tabId || !side) return;
    event.preventDefault();
    splitWith(ctx.id, tabId, side);
  };
  return { over, leave, drop };
}

/** 编辑区整体：标签条 + 正文（可带预览、可分屏）。
 *  标签条和正文竖排成一个整体，再和侧栏左右并排。 */
export function Stage(props: { preview?: boolean }) {
  const ctx = useMode();
  const [width, setWidth] = createSignal(1200);
  let body: HTMLDivElement | undefined;

  onMount(() => {
    if (!body) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(body);
    onCleanup(() => observer.disconnect());
  });

  // 预览不再"绝对宽度"：编辑区剩不到 520px 就改放下边，宽度上限也留出这个余量
  const stacked = () => width() < 900 || width() - ctx.session.preview < 520;
  const tiny = () => width() < 620;
  const previewMax = () => Math.max(280, width() - 520);
  const splitMax = () => Math.max(280, width() - 420);
  const split = () => ctx.session.splitTab !== "";
  const zone = () => (draggingTab() ? dropSide() : null);
  const drag = zoneHandlers(ctx, split);

  // 很窄时默认收起预览；用户仍可手动展开
  createEffect(() => {
    if (props.preview && tiny() && ctx.session.previewOpen) ctx.patch({ previewOpen: false });
  });

  return (
    <div class="stage">
      <TabStrip />

      <div
        class="stage__body"
        ref={body}
        classList={{ "is-stacked": stacked() }}
        onDragOver={drag.over}
        onDragLeave={drag.leave}
        onDrop={drag.drop}
      >
        <Show
          when={split()}
          fallback={
            <>
              <main class="paper">
                <EditorSurface />
                <PaperEmpty />
              </main>
              <Show when={props.preview}>
                <PreviewArea stacked={stacked} max={previewMax} />
              </Show>
            </>
          }
        >
          <SplitView max={splitMax} />
        </Show>

        <Show when={zone()}>{(side) => <div class={`dropzone dropzone--${side()}`} />}</Show>
      </div>
    </div>
  );
}
