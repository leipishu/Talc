import { For, Show, createEffect, on, onCleanup, onMount } from "solid-js";
import { openFile } from "../../app/document";
import {
  activateTab,
  closeGroup,
  closeTab,
  currentMode,
  groupTabs,
  sessions,
  setFocusPane,
  tabName,
} from "../../app/modes/store";
import type { ModeId, Pane, TabState } from "../../app/modes/types";
import { showToast } from "../../app/store";
import { t } from "../../i18n";
import { IconPlus, IconX } from "../icons";
import { attachStrip } from "./stripScroll";
import {
  clickSuppressed,
  dragLabel,
  dragWidth,
  draggingTab,
  dropIndex,
  startTabDrag,
} from "./tabDrag";

/** 落点轮廓：和被拖的标签同宽，只画一个虚线框。
 *  实体在光标上（那是真标签的克隆），条上留的是"它会插在这里"的位置，
 *  其它标签因此真的让开。 */
function TabGhost() {
  return (
    <div class="tab tab--ghost" style={{ width: `${dragWidth()}px` }} aria-hidden="true">
      <span class="tab__name">{dragLabel()}</span>
    </div>
  );
}

function close(mode: ModeId, tabId: string): void {
  if (closeTab(mode, tabId) === "dirty") showToast(t("tab.closeDirty"));
}

/** 一个标签。index 是"去掉被拖那一篇之后"的组内序号，拖放计算直接用它。 */
function Tab(props: { mode: ModeId; tab: TabState; index: number }) {
  const active = () => {
    const now = sessions[props.mode];
    return props.tab.group === "split"
      ? now.splitTab === props.tab.id
      : now.activeTab === props.tab.id;
  };

  return (
    <div
      class="tab"
      classList={{ "is-on": active() }}
      role="tab"
      aria-selected={active()}
      title={props.tab.path ?? t("app.untitled")}
      data-tab-index={props.index}
      data-tab-id={props.tab.id}
      onPointerDown={(event) => startTabDrag(event, props.tab.id, tabName(props.tab))}
      onClick={() => {
        if (clickSuppressed()) return;
        activateTab(props.mode, props.tab.id);
      }}
      onAuxClick={(event) => {
        if (event.button !== 1) return;
        event.preventDefault();
        close(props.mode, props.tab.id);
      }}
    >
      <span class="tab__name">{tabName(props.tab)}</span>
      <Show when={props.tab.dirty}>
        <span class="tab__dot" title={t("app.unsaved")} />
      </Show>
      <button
        class="tab__close"
        title={t("tab.close")}
        aria-label={t("tab.close")}
        onClick={(event) => {
          event.stopPropagation();
          close(props.mode, props.tab.id);
        }}
      >
        <IconX size={9} />
      </button>
    </div>
  );
}

/** 标签条右端：在这一栏新开文件，或整栏关掉。 */
function GroupActions(props: { pane: Pane }) {
  const id = () => currentMode();

  const open = () => {
    const mode = id();
    if (mode) setFocusPane(mode, props.pane);
    void openFile();
  };
  const shut = () => {
    const mode = id();
    if (!mode) return;
    if (closeGroup(mode, props.pane) === "dirty") showToast(t("tab.closeDirty"));
  };

  return (
    <>
      <button class="tabstrip__add" title={t("tab.open")} onClick={open}>
        <IconPlus size={12} />
      </button>
      <button class="tabstrip__add tabstrip__shut" title={t("tab.closeGroup")} onClick={shut}>
        <IconX size={11} />
      </button>
    </>
  );
}

/** FLIP：状态一变，先按旧位置算位移，再用 WAAPI 滑到新位置。
 *  这样"替身插进来"时，其它标签是真的挪过去，而不是瞬移。 */
function useFlip(strip: () => HTMLElement | undefined, track: () => unknown): void {
  const last = new Map<string, DOMRect>();

  const snapshot = () => {
    last.clear();
    const el = strip();
    if (!el) return;
    for (const node of el.querySelectorAll<HTMLElement>("[data-tab-id]")) {
      const id = node.dataset.tabId;
      if (id) last.set(id, node.getBoundingClientRect());
    }
  };

  /** 横向滚动会把整条标签一起推走，那不是"换位"，不该做位移动画：
   *  滚动时掐掉在跑的动画，再把基准重新量一遍。
   *  （打开文章时标签条会自动滚到新标签，不重新量的话下一次变化
   *  会把滚动距离当成位移，整条标签滑出去几百像素。） */
  const resync = () => {
    const el = strip();
    if (el) {
      for (const node of el.querySelectorAll<HTMLElement>("[data-tab-id]")) {
        for (const anim of node.getAnimations()) anim.cancel();
      }
    }
    snapshot();
  };

  onMount(() => {
    snapshot();
    const el = strip();
    el?.addEventListener("scroll", resync, { passive: true });
    onCleanup(() => el?.removeEventListener("scroll", resync));
  });

  createEffect(
    on(
      track,
      () => {
        const el = strip();
        if (el) {
          for (const node of el.querySelectorAll<HTMLElement>("[data-tab-id]")) {
            const before = last.get(node.dataset.tabId ?? "");
            if (!before) continue;
            const dx = before.left - node.getBoundingClientRect().left;
            // 超过一个标签宽的位移只可能是滚动或换栏，不做横向滑行
            if (Math.abs(dx) < 1 || Math.abs(dx) > node.offsetWidth + 32) continue;
            node.animate([{ transform: `translateX(${dx}px)` }, { transform: "translateX(0)" }], {
              duration: 150,
              easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
            });
          }
        }
        snapshot();
      },
      { defer: true },
    ),
  );
}

/** 这一栏当前选中的标签 id（跟随响应式）。 */
function activeId(mode: ModeId | null, pane: Pane): string {
  if (!mode) return "";
  return pane === "split" ? sessions[mode].splitTab : sessions[mode].activeTab;
}

/** 切标签后把当前标签滚进可视区，标签一多也不会"选中了却看不见"。 */
function useReveal(strip: () => HTMLElement | undefined, track: () => unknown): void {
  createEffect(() => {
    void track();
    requestAnimationFrame(() => {
      strip()?.querySelector<HTMLElement>(".tab.is-on")?.scrollIntoView({ block: "nearest" });
    });
  });
}

/** 一栏的标签条：只列这一组自己的标签，加号也开在这一组里。
 *  拖动时被拖的那一篇从条上摘下，落点位置放一个同形的半透明替身，其它标签滑过去。 */
export function TabStrip(props: { pane: Pane }) {
  const id = () => currentMode();

  // 去掉被拖那一篇之后的列表：元素还是同一批 store 对象，For 不会重建 DOM
  const list = () => {
    const mode = id();
    if (!mode) return [];
    const drag = draggingTab();
    return groupTabs(mode, props.pane).filter((tab) => tab.id !== drag);
  };

  // 占位块插在第几个之前；null 表示不显示
  const insert = () => {
    const at = dropIndex();
    return at && at.group === props.pane && draggingTab() ? at.index : null;
  };

  let strip: HTMLDivElement | undefined;
  useFlip(
    () => strip,
    () => [list().length, insert()],
  );

  useReveal(
    () => strip,
    () => [list().length, activeId(id(), props.pane)],
  );

  return (
    <div
      class="tabstrip"
      ref={(el) => {
        strip = el;
        attachStrip(el);
      }}
      role="tablist"
      aria-label={t("tab.list")}
      data-tab-group={props.pane}
    >
      <Show when={id()} keyed>
        {(mode) => (
          <>
            <For each={list()}>
              {(tab, index) => (
                <>
                  <Show when={insert() === index()}>
                    <TabGhost />
                  </Show>
                  <Tab mode={mode} tab={tab} index={index()} />
                </>
              )}
            </For>
            <Show when={insert() === list().length}>
              <TabGhost />
            </Show>
          </>
        )}
      </Show>

      <GroupActions pane={props.pane} />
    </div>
  );
}
