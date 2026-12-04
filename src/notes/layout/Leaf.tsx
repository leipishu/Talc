import { For, Show, createMemo } from "solid-js";
import { t } from "../../i18n";
import { IconChevron, IconPlus, IconX } from "../../ui/icons";
import { Splitter } from "../../ui/shell/Splitter";
import { useWidth } from "../../ui/shell/useWidth";
import { FormatBar } from "../../editor/kit/FormatBar";
import { Preview } from "../../preview/Preview";
import { NotesEditor } from "../editor/NotesEditor";
import { viewOf } from "../editor/cache";
import { ConflictBar } from "./ConflictBar";
import { createUntitled } from "../fileOps";
import { findLeaf } from "../layout/layoutTree";
import { focusLeaf } from "../store/pane";
import { activateTab, closeTab } from "../store/tabs";
import { setWorkspace, workspace } from "../store/workspace";
import { tabName } from "../tabs/name";

function Empty() {
  return (
    <div class="nempty">
      <p class="nempty__title">{t("notes.tab.empty")}</p>
      <p class="nempty__hint">{t("notes.tab.emptyHint")}</p>
      <button class="nbtn nbtn--primary" onClick={() => void createUntitled()}>
        {t("notes.tree.newNote")}
      </button>
    </div>
  );
}

function Tab(props: { id: string; active: boolean }) {
  const tab = () => workspace.tabs[props.id];
  return (
    <div
      class="ntab"
      classList={{ "is-on": props.active }}
      title={tab()?.path ?? t("notes.tab.untitled")}
      onClick={() => activateTab(props.id)}
      onAuxClick={(event) => {
        if (event.button !== 1) return;
        event.preventDefault();
        closeTab(props.id);
      }}
    >
      <span class="ntab__name">{tabName(tab()?.path ?? null) || t("notes.tab.untitled")}</span>
      <Show when={tab()?.dirty}>
        <span class="ntab__dot" aria-label={t("notes.status.unsaved")} />
      </Show>
      <button
        class="ntab__close"
        title={t("notes.tab.close")}
        aria-label={t("notes.tab.close")}
        onClick={(event) => {
          event.stopPropagation();
          closeTab(props.id);
        }}
      >
        <IconX size={11} />
      </button>
    </div>
  );
}

/** 编辑区：格式栏（直观模式）+ 正文 + 源码预览（源码模式）。
 *  与博客的 `EditorSurface` + `PanePreview` 同一套组合，只是按叶子而不是按窗格。 */
function LeafBody(props: { leafId: string; tabId: string }) {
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
      <Show when={mode() === "wysiwyg"}>
        <FormatBar view={() => viewOf(props.leafId)} />
      </Show>

      <div class="nleaf__main" classList={{ "is-stacked": stacked() }}>
        <div class="nleaf__edit">
          <NotesEditor leafId={props.leafId} tabId={props.tabId} />
        </div>

        <Show when={mode() === "source"}>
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
              axis={stacked() ? "y" : "x"}
              invert
              size={size}
              reset={stacked() ? 260 : 380}
              onResize={resize}
            />
            <Preview
              text={() => tab()?.text ?? ""}
              title={tabName(tab()?.path ?? null)}
              meta={false}
              open={() => true}
              size={size}
              stacked={stacked}
              onCollapse={() => setWorkspace("preview", "open", false)}
            />
          </Show>
        </Show>
      </div>
    </div>
  );
}

/** 一个叶子：标签条 + 编辑区（或空态）。 */
export function Leaf(props: { leafId: string }) {
  const leaf = createMemo(() => findLeaf(workspace.layout, props.leafId));
  const ids = createMemo(() => leaf()?.tabs ?? []);
  const active = createMemo(() => leaf()?.active ?? null);

  return (
    <section
      class="nleaf"
      classList={{ "is-active": workspace.activeLeaf === props.leafId }}
      onPointerDown={() => focusLeaf(props.leafId)}
    >
      <div class="ntabs">
        <div class="ntabs__list">
          <For each={ids()}>{(id) => <Tab id={id} active={id === active()} />}</For>
        </div>

        <div class="ntabs__actions">
          <button
            class="icon-btn"
            title={t("notes.tree.newNote")}
            aria-label={t("notes.tree.newNote")}
            onClick={() => void createUntitled()}
          >
            <IconPlus size={14} />
          </button>
        </div>
      </div>

      {/* 不用函数子节点：Show 卸载后那个访问器再被读到会抛 "stale value"，
          而编辑器是异步挂载的，正好会踩到这条时序。 */}
      <Show when={active()} fallback={<Empty />}>
        <Show when={workspace.tabs[active() ?? ""]?.external}>
          <ConflictBar tabId={active() ?? ""} />
        </Show>
        <LeafBody leafId={props.leafId} tabId={active() ?? ""} />
      </Show>
    </section>
  );
}
