import { For, Show, createSignal } from "solid-js";
import { openFile } from "../../app/document";
import {
  activateTab,
  closeGroup,
  closeOthers,
  closeRight,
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
import { TabMenu } from "./TabMenu";
import type { TabMenuItem } from "./TabMenu";
import { useFlip, useReveal } from "./stripMotion";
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
function Tab(props: {
  mode: ModeId;
  tab: TabState;
  index: number;
  onMenu: (event: MouseEvent) => void;
}) {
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
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        props.onMenu(event);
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

/** 这一栏当前选中的标签 id（跟随响应式）。 */
function activeId(mode: ModeId | null, pane: Pane): string {
  if (!mode) return "";
  return pane === "split" ? sessions[mode].splitTab : sessions[mode].activeTab;
}

/** 标签条的列表部分：拖动时被拖的那一篇从条上摘下，落点位置放一个同形的替身。 */
function TabList(props: {
  tabs: TabState[];
  insert: number | null;
  onMenu: (event: MouseEvent, tab: TabState) => void;
}) {
  return (
    <Show when={currentMode()} keyed>
      {(mode) => (
        <>
          <For each={props.tabs}>
            {(tab, index) => (
              <>
                <Show when={props.insert === index()}>
                  <TabGhost />
                </Show>
                <Tab
                  mode={mode}
                  tab={tab}
                  index={index()}
                  onMenu={(event) => props.onMenu(event, tab)}
                />
              </>
            )}
          </For>
          <Show when={props.insert === props.tabs.length}>
            <TabGhost />
          </Show>
        </>
      )}
    </Show>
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
 *  拖动时被拖的那一篇从条上摘下，落点位置放一个同形的半透明替身，其它标签滑过去。 */
export function TabStrip(props: { pane: Pane }) {
  const id = () => currentMode();
  const [menu, setMenu] = createSignal<StripMenuState | null>(null);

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
    "tab is-on",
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
      <TabList
        tabs={list()}
        insert={insert()}
        onMenu={(event, tab) => setMenu({ x: event.clientX, y: event.clientY, tab })}
      />
      <GroupActions pane={props.pane} />
      <StripMenu menu={menu()} onDone={() => setMenu(null)} />
    </div>
  );
}
