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

/** 拖动相关的属性单独抽出来，Tab 组件就不会越写越长。 */
function dragProps(tab: TabState, index: number, hover: (at: DropAt) => void) {
  return {
    start: (event: DragEvent) => {
      setDraggingTab(tab.id);
      // 自定义类型：别让编辑器把自己的 drop 处理当成"插入文本"
      event.dataTransfer?.setData("application/x-talc-tab", tab.id);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    },
    end: () => setDraggingTab(null),
    over: (event: DragEvent) => {
      event.preventDefault();
      // 不设 dropEffect 的话浏览器判定为"禁止投放"，光标变成禁止图标
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
      hover({ index, after: event.clientX > box.left + box.width / 2 });
    },
  };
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
  const drag = dragProps(props.tab, props.index, props.hover);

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
      onDragStart={drag.start}
      onDragEnd={drag.end}
      onDragOver={drag.over}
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
    if (!mode || !from) return;
    // 落在标签条空白处就当作"移到末尾"
    if (!at) {
      moveTab(mode, from, sessions[mode].tabs.length);
      return;
    }
    moveTab(mode, from, at.after ? at.index + 1 : at.index);
  };

  return (
    <div
      class="tabstrip"
      ref={strip}
      role="tablist"
      aria-label={t("tab.list")}
      onDragOver={(event) => {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      }}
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
