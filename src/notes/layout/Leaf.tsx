import { For, Show, Suspense, createMemo, lazy } from "solid-js";
import { t } from "../../i18n";
import { IconPlus, IconSplitDown, IconSplitRight, IconX } from "../../ui/icons";
import { createUntitled } from "../io";
import { findLeaf } from "../layout/layoutTree";
import type { SplitSide } from "../layout/layoutTree";
import { focusLeaf, splitActive } from "../store/pane";
import { activateTab, closeTab } from "../store/tabs";
import { workspace } from "../store/workspace";
import { tabName } from "../tabs/name";

/** 编辑器整块懒加载：外壳先出现，CodeMirror 的 chunk 随后到位。 */
const NotesEditor = lazy(() =>
  import("../editor/NotesEditor").then((module) => ({ default: module.NotesEditor })),
);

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

/** 一个叶子：标签条 + 编辑器（或空态）。 */
export function Leaf(props: { leafId: string }) {
  const leaf = createMemo(() => findLeaf(workspace.layout, props.leafId));
  const ids = createMemo(() => leaf()?.tabs ?? []);
  const active = createMemo(() => leaf()?.active ?? null);

  const split = (side: SplitSide): void => {
    focusLeaf(props.leafId);
    splitActive(side);
  };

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
          <button
            class="icon-btn"
            title={t("notes.pane.splitRight")}
            aria-label={t("notes.pane.splitRight")}
            onClick={() => split("right")}
          >
            <IconSplitRight size={14} />
          </button>
          <button
            class="icon-btn"
            title={t("notes.pane.splitDown")}
            aria-label={t("notes.pane.splitDown")}
            onClick={() => split("bottom")}
          >
            <IconSplitDown size={14} />
          </button>
        </div>
      </div>

      <Show when={active()} fallback={<Empty />}>
        {(tabId) => (
          <Suspense fallback={<div class="notes-editor" />}>
            <NotesEditor leafId={props.leafId} tabId={tabId()} />
          </Suspense>
        )}
      </Show>
    </section>
  );
}
