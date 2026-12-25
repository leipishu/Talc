import { For, Show, createSignal } from "solid-js";
import { openFile } from "../../app/openFiles";
import {
  activateTab,
  closeGroup,
  closeOthers,
  closeRight,
  closeTab,
  currentMode,
  groupTabs,
  leafIds,
  paneTab,
  setFocusPane,
  tabName,
} from "../../app/modes/store";
import { PaneView } from "./PaneView";
import type { LeafId, ModeId, TabState } from "../../app/modes/types";
import { showToast } from "../../app/store";
import { t } from "../../i18n";
import { IconPlus, IconSplitRight, IconX } from "../icons";
import { attachStrip } from "./stripScroll";
import { openExport } from "../../app/export/state";
import { isDesktop } from "../../ipc";
import { targetOf } from "../../app/export/target";
import { TabMenu } from "./TabMenu";
import type { TabMenuItem } from "./TabMenu";
import { useFlip, useReveal } from "./stripMotion";
import { MAX_LEAVES } from "../../layout/layoutTree";
import type { SplitSide } from "../../layout/layoutTree";
import { splitPane } from "../../app/modes/layout";
import { newLeafId } from "../../app/modes/migrate";
import { clickSuppressed, dragLabel, dragWidth, draggingTab, startTabDrag } from "./tabDrag";
import { dropTarget } from "./dropTarget";
import { TabLang } from "./TabLang";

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

/** 一个标签。index 是"去掉被拖那一篇之后"的组内序号，拖放计算直接用它。
 *
 *  模式在动作发生时才读，不在渲染时锁死：标签条不该因为一次模式信号的空档
 *  （热更新期间模块实例不一致就是这种空档）整条消失。 */
function Tab(props: { tab: TabState; index: number; onMenu: (event: MouseEvent) => void }) {
  const active = () => {
    const mode = currentMode();
    if (!mode) return false;
    return paneTab(mode, props.tab.group) === props.tab.id;
  };
  const close = () => {
    const mode = currentMode();
    if (!mode) return;
    if (closeTab(mode, props.tab.id) === "dirty") showToast(t("tab.closeDirty"));
  };

  return (
    <div
      class="tab"
      classList={{ "is-on": active(), "is-diff": props.tab.virtual?.kind === "diff" }}
      role="tab"
      aria-selected={active()}
      title={props.tab.virtual ? tabName(props.tab) : (props.tab.path ?? t("app.untitled"))}
      data-tab-index={props.index}
      data-tab-id={props.tab.id}
      onPointerDown={(event) => startTabDrag(event, props.tab.id, tabName(props.tab))}
      onClick={() => {
        if (clickSuppressed()) return;
        const mode = currentMode();
        if (mode) activateTab(mode, props.tab.id);
      }}
      onAuxClick={(event) => {
        if (event.button !== 1) return;
        event.preventDefault();
        close();
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        props.onMenu(event);
      }}
    >
      <span class="tab__name">{tabName(props.tab)}</span>
      <TabLang path={props.tab.path} />
      <Show when={props.tab.dirty}>
        <span class="tab__dot" title={t("app.unsaved")} />
      </Show>
      <button
        class="tab__close"
        title={t("tab.close")}
        aria-label={t("tab.close")}
        onClick={(event) => {
          event.stopPropagation();
          close();
        }}
      >
        <IconX size={9} />
      </button>
    </div>
  );
}

/** 右键菜单的四向分屏项：到 4 叶上限时整组置灰，关栏只剩一栏时也置灰。 */
function splitItems(args: {
  full: boolean;
  single: boolean;
  split: (side: SplitSide) => void;
  shut: () => void;
}): TabMenuItem[] {
  const { full, single, split, shut } = args;
  return [
    { label: t("pane.splitLeft"), disabled: full, run: () => split("left") },
    { label: t("pane.splitRight"), disabled: full, run: () => split("right") },
    { label: t("pane.splitUp"), disabled: full, run: () => split("top") },
    { label: t("pane.splitDown"), disabled: full, run: () => split("bottom") },
    { label: t("tab.closeGroup"), disabled: single, run: shut },
  ];
}

/** 标签条右端：分屏、在这一栏新开文件、整栏关掉。
 *
 *  分屏按钮点一下就向右分屏（最常用的一侧），右键才展开四向菜单——按钮是按钮，
 *  菜单是菜单，不用点开才知道能分屏。两者与拖拽走同一套 splitPane，到 4 叶上限时置灰。 */
function GroupActions(props: { leafId: LeafId; single: boolean }) {
  const id = () => currentMode();
  const [menu, setMenu] = createSignal<{ x: number; y: number } | null>(null);

  const open = () => {
    const mode = id();
    if (mode) setFocusPane(mode, props.leafId);
    void openFile();
  };
  const shut = () => {
    const mode = id();
    if (!mode) return;
    if (closeGroup(mode, props.leafId) === "dirty") showToast(t("tab.closeDirty"));
  };
  const split = (side: SplitSide) => {
    const mode = id();
    if (mode) splitPane(mode, props.leafId, side, newLeafId());
  };

  const items = (): TabMenuItem[] => {
    const mode = id();
    const full = mode ? leafIds(mode).length >= MAX_LEAVES : true;
    return splitItems({ full, single: props.single, split, shut });
  };

  return (
    <>
      <button
        class="tabstrip__add"
        title={t("pane.splitHint")}
        aria-haspopup="menu"
        onClick={() => split("right")}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenu({ x: event.clientX, y: event.clientY });
        }}
      >
        <IconSplitRight size={12} />
      </button>
      <button class="tabstrip__add" title={t("tab.open")} onClick={open}>
        <IconPlus size={12} />
      </button>
      <Show when={!props.single}>
        <button class="tabstrip__add tabstrip__shut" title={t("tab.closeGroup")} onClick={shut}>
          <IconX size={11} />
        </button>
      </Show>
      <Show when={menu()}>
        {(pos) => (
          <TabMenu
            x={pos().x}
            y={pos().y}
            title={t("pane.split")}
            items={items()}
            onDone={() => setMenu(null)}
          />
        )}
      </Show>
    </>
  );
}

/** 这一栏当前选中的标签 id（跟随响应式）。 */
function activeId(mode: ModeId | null, leafId: LeafId): string {
  if (!mode) return "";
  return paneTab(mode, leafId);
}

/** 标签条的列表部分：拖动时被拖的那一篇从条上摘下，落点位置放一个同形的替身。 */
function TabList(props: {
  tabs: TabState[];
  insert: number | null;
  onMenu: (event: MouseEvent, tab: TabState) => void;
}) {
  return (
    <>
      <For each={props.tabs}>
        {(tab, index) => (
          <>
            <Show when={props.insert === index()}>
              <TabGhost />
            </Show>
            <Tab tab={tab} index={index()} onMenu={(event) => props.onMenu(event, tab)} />
          </>
        )}
      </For>
      <Show when={props.insert === props.tabs.length}>
        <TabGhost />
      </Show>
    </>
  );
}

interface StripMenuState {
  x: number;
  y: number;
  tab: TabState;
}

/** 标签右键菜单：关闭拦脏标签，批量关闭里有一篇脏就整批拒绝。 */
function StripMenu(props: { menu: StripMenuState | null; onDone: () => void }) {
  const items = (tab: TabState): TabMenuItem[] => {
    const mode = currentMode();
    if (!mode) return [];
    const list = groupTabs(mode, tab.group);
    const at = list.findIndex((item) => item.id === tab.id);
    const warn = (result: ReturnType<typeof closeTab>) => {
      if (result === "dirty") showToast(t("tab.closeDirty"));
    };
    return [
      {
        label: t("export.action"),
        disabled: !isDesktop || !tab.path || tab.virtual !== undefined,
        run: () => openExport(targetOf(mode, tab.id)),
      },
      { label: t("ctx.closeTab"), run: () => warn(closeTab(mode, tab.id)) },
      {
        label: t("ctx.closeOthers"),
        disabled: list.length <= 1,
        run: () => warn(closeOthers(mode, tab.id)),
      },
      {
        label: t("ctx.closeRight"),
        disabled: at < 0 || at === list.length - 1,
        run: () => warn(closeRight(mode, tab.id)),
      },
    ];
  };

  return (
    <Show when={props.menu}>
      {(state) => (
        <TabMenu
          x={state().x}
          y={state().y}
          title={tabName(state().tab)}
          items={items(state().tab)}
          onDone={props.onDone}
        />
      )}
    </Show>
  );
}

/** 一栏的标签条：只列这一组自己的标签，加号也开在这一组里。
 *  拖动时被拖的那一篇从条上摘下，落点位置放一个同形的半透明替身，其它标签滑过去。
 *
 *  结构上与笔记的 `.ntabs` 一致：标签列表单独滚动，右侧按钮固定在条尾。
 *  少了这层分层，按钮会跟着标签一起滚，标签少的时候还贴在标签后面而不是最右边。 */
export function TabStrip(props: { leafId: LeafId }) {
  const id = () => currentMode();
  const [menu, setMenu] = createSignal<StripMenuState | null>(null);

  // 去掉被拖那一篇之后的列表：元素还是同一批 store 对象，For 不会重建 DOM
  const list = () => {
    const mode = id();
    if (!mode) return [];
    const drag = draggingTab();
    return groupTabs(mode, props.leafId).filter((tab) => tab.id !== drag);
  };

  // 占位块插在第几个之前；null 表示不显示
  const insert = () => {
    const at = dropTarget();
    return at?.kind === "insert" && at.leafId === props.leafId && draggingTab() ? at.index : null;
  };

  let strip: HTMLDivElement | undefined;

  // 标签的文字、脏标记与选中态都会改变宽度：一起进 FLIP 的触发键，
  // 这样激活加粗、保存后小圆点消失时相邻标签也是滑过去而不是瞬移。
  const active = () => activeId(id(), props.leafId);
  const signature = () => {
    const current = active();
    return list()
      .map((tab) => `${tab.id}:${tabName(tab)}:${tab.dirty ? 1 : 0}:${tab.id === current ? 1 : 0}`)
      .join("|");
  };
  // 触发键必须是可比较的原始值：落点信号每帧都换对象，否则每次指针移动都会重跑 FLIP
  useFlip(
    () => strip,
    () => `${signature()}|${insert() ?? ""}`,
  );
  useReveal(() => strip, active, "tab is-on");

  // 分屏时每栏各带一个视图开关；单栏时顶栏那组就是它，这里不重复摆
  const split = () => {
    const mode = id();
    return mode ? leafIds(mode).length > 1 : false;
  };

  return (
    <div class="tabstrip" data-leaf-id={props.leafId}>
      <div
        class="tabstrip__list"
        ref={(el) => {
          strip = el;
          attachStrip(el);
        }}
        role="tablist"
        aria-label={t("tab.list")}
      >
        <TabList
          tabs={list()}
          insert={insert()}
          onMenu={(event, tab) => setMenu({ x: event.clientX, y: event.clientY, tab })}
        />
      </div>
      <Show when={split()}>
        <PaneView mode={id() as ModeId} leafId={props.leafId} />
      </Show>
      <GroupActions leafId={props.leafId} single={!split()} />
      <StripMenu menu={menu()} onDone={() => setMenu(null)} />
    </div>
  );
}
