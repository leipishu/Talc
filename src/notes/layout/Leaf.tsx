import { For, Show, createMemo } from "solid-js";
import { t } from "../../i18n";
import { IconPlus, IconX } from "../../ui/icons";
import { Async } from "../../app/async";
import { chunk } from "../../app/chunks";
import { ConflictBar } from "./ConflictBar";
import { openNewNote } from "../templates/store";
import { findLeaf } from "../layout/layoutTree";
import { focusLeaf } from "../store/pane";
import { activateTab, closeTab } from "../store/tabs";
import { workspace } from "../store/workspace";
import { tabName } from "../tabs/name";

function Empty() {
  return (
    <div class="nempty">
      <p class="nempty__title">{t("notes.tab.empty")}</p>
      <p class="nempty__hint">{t("notes.tab.emptyHint")}</p>
      <button class="nbtn nbtn--primary" onClick={() => openNewNote()}>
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

/** 正文块按需加载：它把编辑器与 markdown 渲染一起拖进来，
 *  入口不该为它等一次下载。fallback 保持同样的布局，避免高度跳一下。 */
const LeafBody = Async("chunk:notes-leaf", chunk.notesLeaf, () => <div class="nleaf__body" />);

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
            onClick={() => openNewNote()}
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
