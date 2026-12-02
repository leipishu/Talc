import { For, Show, createEffect } from "solid-js";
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
import { clickSuppressed, draggingTab, dropIndex, ghost, startTabDrag } from "./tabDrag";

function close(mode: ModeId, tabId: string): void {
  if (closeTab(mode, tabId) === "dirty") showToast(t("tab.closeDirty"));
}

function Tab(props: { mode: ModeId; tab: TabState; index: number; total: number }) {
  const active = () => {
    const now = sessions[props.mode];
    return props.tab.group === "split"
      ? now.splitTab === props.tab.id
      : now.activeTab === props.tab.id;
  };
  // 插入位置：落在某个标签左侧 / 末尾标签的右侧
  const marker = () => {
    const at = dropIndex();
    if (at === null) return null;
    if (at === props.index) return "before";
    if (at === props.index + 1 && at === props.total) return "after";
    return null;
  };

  return (
    <div
      class="tab"
      classList={{
        "is-on": active(),
        "is-dragging": draggingTab() === props.tab.id,
        "is-drop-before": marker() === "before",
        "is-drop-after": marker() === "after",
      }}
      role="tab"
      aria-selected={active()}
      title={props.tab.path ?? t("app.untitled")}
      data-tab-index={props.index}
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
function GroupActions(props: { pane: Pane; count: number }) {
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
      <Show when={props.count > 0}>
        <button class="tabstrip__add tabstrip__shut" title={t("tab.closeGroup")} onClick={shut}>
          <IconX size={11} />
        </button>
      </Show>
    </>
  );
}

/** 一栏的标签条：只列这一组自己的标签，加号也开在这一组里。
 *  两栏各一条，互不影响。 */
export function TabStrip(props: { pane: Pane }) {
  const id = () => currentMode();
  const tabs = () => {
    const mode = id();
    return mode ? groupTabs(mode, props.pane) : [];
  };

  let strip: HTMLDivElement | undefined;

  // 切标签后把当前标签滚进可视区，标签一多也不会"选中了却看不见"
  createEffect(() => {
    const mode = id();
    void tabs().length;
    void (mode
      ? props.pane === "split"
        ? sessions[mode].splitTab
        : sessions[mode].activeTab
      : "");
    requestAnimationFrame(() => {
      strip?.querySelector<HTMLElement>(".tab.is-on")?.scrollIntoView({ block: "nearest" });
    });
  });

  return (
    <div
      class="tabstrip"
      ref={strip}
      role="tablist"
      aria-label={t("tab.list")}
      data-tab-group={props.pane}
    >
      <Show when={id()} keyed>
        {(mode) => (
          <For each={tabs()}>
            {(tab, index) => <Tab mode={mode} tab={tab} index={index()} total={tabs().length} />}
          </For>
        )}
      </Show>

      <GroupActions pane={props.pane} count={tabs().length} />

      <Show when={ghost()}>
        {(g) => (
          <div class="tab-ghost" style={{ left: `${g().x + 12}px`, top: `${g().y + 10}px` }}>
            {g().label}
          </div>
        )}
      </Show>
    </div>
  );
}
