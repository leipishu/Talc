import { For, Show, createEffect } from "solid-js";
import { openFile } from "../../app/document";
import { activateTab, closeTab, currentMode, sessions, tabName } from "../../app/modes/store";
import type { ModeId, TabState } from "../../app/modes/types";
import { showToast } from "../../app/store";
import { t } from "../../i18n";
import { IconPlus, IconX } from "../icons";

function close(mode: ModeId, tabId: string): void {
  if (closeTab(mode, tabId) === "dirty") showToast(t("tab.closeDirty"));
}

function Tab(props: { mode: ModeId; tab: TabState }) {
  const active = () => sessions[props.mode].activeTab === props.tab.id;

  return (
    <div
      class="tab"
      classList={{ "is-on": active() }}
      role="tab"
      aria-selected={active()}
      title={props.tab.path ?? t("app.untitled")}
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
 *  它是"多开"的可见载体，所以即使一个文件都没开也保留一个「+」入口。 */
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
        {(mode) => <For each={tabs()}>{(tab) => <Tab mode={mode} tab={tab} />}</For>}
      </Show>

      <button class="tabstrip__add" title={t("tab.open")} onClick={() => void openFile()}>
        <IconPlus size={12} />
      </button>
    </div>
  );
}
