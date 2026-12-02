import { For, Show, createEffect } from "solid-js";
import { openFile } from "../../app/document";
import { activateTab, closeTab, currentMode, sessions, tabName } from "../../app/modes/store";
import type { ModeId, TabState } from "../../app/modes/types";
import { showToast } from "../../app/store";
import { t } from "../../i18n";
import { IconPlus, IconX } from "../icons";
import { clickSuppressed, draggingTab, dropIndex, ghost, startTabDrag } from "./tabDrag";

function close(mode: ModeId, tabId: string): void {
  if (closeTab(mode, tabId) === "dirty") showToast(t("tab.closeDirty"));
}

function Tab(props: { mode: ModeId; tab: TabState; index: number; total: number }) {
  const state = () => sessions[props.mode];
  const active = () => state().activeTab === props.tab.id;
  // 在另一栏里开着：给一条窄边提示，避免"同一个文件怎么有两份"的困惑
  const other = () => state().splitTab === props.tab.id;

  // 插入位置标记：落在某个标签左侧 / 末尾标签的右侧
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
        "is-other": other(),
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

/** 标签条：一个模式里打开的全部文件。
 *  拖动换位置；拖到编辑区左右边缘会分屏（落点由编辑区自己接管）。 */
export function TabStrip() {
  const id = () => currentMode();
  const tabs = () => {
    const mode = id();
    return mode ? sessions[mode].tabs : [];
  };

  let strip: HTMLDivElement | undefined;

  // 切标签后把当前标签滚进可视区，标签一多也不会"选中了却看不见"
  createEffect(() => {
    const mode = id();
    void (mode ? sessions[mode].activeTab : "");
    requestAnimationFrame(() => {
      strip?.querySelector<HTMLElement>(".tab.is-on")?.scrollIntoView({ block: "nearest" });
    });
  });

  return (
    <div class="tabstrip" ref={strip} role="tablist" aria-label={t("tab.list")}>
      <Show when={id()} keyed>
        {(mode) => (
          <For each={tabs()}>
            {(tab, index) => <Tab mode={mode} tab={tab} index={index()} total={tabs().length} />}
          </For>
        )}
      </Show>

      <button class="tabstrip__add" title={t("tab.open")} onClick={() => void openFile()}>
        <IconPlus size={12} />
      </button>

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
