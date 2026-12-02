import { For, Show, createEffect, createSignal } from "solid-js";
import { openFile } from "../../app/document";
import {
  activateTab,
  closeTab,
  currentMode,
  moveTab,
  sessions,
  tabName,
} from "../../app/modes/store";
import type { ModeId, TabState } from "../../app/modes/types";
import { showToast } from "../../app/store";
import { t } from "../../i18n";
import { IconPlus, IconX } from "../icons";
import { draggingTab, setDraggingTab } from "./tabDrag";

interface DropAt {
  index: number;
  after: boolean;
}

function close(mode: ModeId, tabId: string): void {
  if (closeTab(mode, tabId) === "dirty") showToast(t("tab.closeDirty"));
}

function Tab(props: {
  mode: ModeId;
  tab: TabState;
  index: number;
  drop: () => DropAt | null;
  hover: (at: DropAt) => void;
}) {
  const state = () => sessions[props.mode];
  const active = () => state().activeTab === props.tab.id;
  // 在另一栏里开着：给一条窄边提示，避免"同一个文件怎么有两份"的困惑
  const other = () => state().splitTab === props.tab.id && !active();
  const marker = () => (props.drop()?.index === props.index ? props.drop()?.after : null);

  return (
    <div
      class="tab"
      classList={{
        "is-on": active(),
        "is-other": other(),
        "is-drop-before": marker() === false,
        "is-drop-after": marker() === true,
      }}
      role="tab"
      aria-selected={active()}
      title={props.tab.path ?? t("app.untitled")}
      draggable={true}
      onDragStart={(event) => {
        setDraggingTab(props.tab.id);
        // 自定义类型：别让编辑器把自己的 drop 处理当成"插入文本"
        event.dataTransfer?.setData("application/x-talc-tab", props.tab.id);
        if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
      }}
      onDragEnd={() => setDraggingTab(null)}
      onDragOver={(event) => {
        event.preventDefault();
        const box = event.currentTarget.getBoundingClientRect();
        props.hover({ index: props.index, after: event.clientX > box.left + box.width / 2 });
      }}
      onClick={() => activateTab(props.mode, props.tab.id)}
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
  const [drop, setDrop] = createSignal<DropAt | null>(null);

  let strip: HTMLDivElement | undefined;

  // 切标签后把当前标签滚进可视区，标签一多也不会"选中了却看不见"
  createEffect(() => {
    const mode = id();
    void (mode ? sessions[mode].activeTab : "");
    requestAnimationFrame(() => {
      strip?.querySelector<HTMLElement>(".tab.is-on")?.scrollIntoView({ block: "nearest" });
    });
  });

  const commit = () => {
    const mode = id();
    const from = draggingTab();
    const at = drop();
    setDrop(null);
    setDraggingTab(null);
    if (!mode || !from || !at) return;
    moveTab(mode, from, at.after ? at.index + 1 : at.index);
  };

  return (
    <div
      class="tabstrip"
      ref={strip}
      role="tablist"
      aria-label={t("tab.list")}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        commit();
      }}
    >
      <Show when={id()} keyed>
        {(mode) => (
          <For each={tabs()}>
            {(tab, index) => (
              <Tab mode={mode} tab={tab} index={index()} drop={drop} hover={setDrop} />
            )}
          </For>
        )}
      </Show>

      <button class="tabstrip__add" title={t("tab.open")} onClick={() => void openFile()}>
        <IconPlus size={12} />
      </button>
    </div>
  );
}
