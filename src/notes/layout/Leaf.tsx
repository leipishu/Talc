import { For, Show, createMemo, createSignal } from "solid-js";
import { t } from "../../i18n";
import { IconNote, IconPlus, IconX } from "../../ui/icons";
import { Async } from "../../app/async";
import { chunk } from "../../app/chunks";
import { attachStrip } from "../../ui/shell/stripScroll";
import { TabMenu } from "../../ui/shell/TabMenu";
import type { TabMenuItem } from "../../ui/shell/TabMenu";
import { useFlip, useReveal } from "../../ui/shell/stripMotion";
import { ConflictBar } from "./ConflictBar";
import { pickNote } from "../io";
import { openNotesExport } from "../export";
import { isDesktop } from "../../ipc";
import { openNewNote } from "../templates/store";
import { collectLeaves, findLeaf } from "../../layout/layoutTree";
import { closeLeaf, focusLeaf } from "../store/pane";
import {
  activateTab,
  closeOthers,
  closeRight,
  closeTab,
  NOTES_VIEWS,
  setTabMode,
} from "../store/tabs";
import { workspace } from "../store/workspace";
import { tabName } from "../tabs/name";
import { Button } from "../../ui/kit/core/Button";
import { IconButton } from "../../ui/kit/core/IconButton";
import { ViewPicker } from "../../ui/shell/ViewPicker";
import { clickSuppressed, dragLabel, dragWidth, draggingTab, startTabDrag } from "../tabs/drag";
import { dropTarget } from "../../ui/shell/dropTarget";
import { TabLang } from "../../ui/shell/TabLang";

function Empty() {
  return (
    <div class="nempty">
      <p class="nempty__title">{t("notes.tab.empty")}</p>
      <p class="nempty__hint">{t("notes.tab.emptyHint")}</p>
      <Button tone="accent" onClick={() => openNewNote()}>
        {t("notes.tree.newNote")}
      </Button>
    </div>
  );
}

/** 落点轮廓：和被拖的标签同宽，只画一个虚线框。
 *  实体在光标上（那是真标签的克隆），条上留的是"它会插在这里"的位置。 */
function TabGhost() {
  return (
    <div class="ntab ntab--ghost" style={{ width: `${dragWidth()}px` }} aria-hidden="true">
      <span class="ntab__name">{dragLabel()}</span>
    </div>
  );
}

/** 一个标签。index 是"去掉被拖那一篇之后"的组内序号，拖放计算直接用它。 */
function Tab(props: {
  id: string;
  active: boolean;
  index: number;
  onMenu: (event: MouseEvent, name: string) => void;
}) {
  const tab = () => workspace.tabs[props.id];
  const name = () => tabName(tab()?.path ?? null) || t("notes.tab.untitled");

  return (
    <div
      class="ntab"
      classList={{ "is-on": props.active }}
      role="tab"
      aria-selected={props.active}
      title={tab()?.path ?? t("notes.tab.untitled")}
      data-tab-id={props.id}
      data-ntab-index={props.index}
      onPointerDown={(event) => startTabDrag(event, props.id, name())}
      onClick={() => {
        if (clickSuppressed()) return;
        activateTab(props.id);
      }}
      onAuxClick={(event) => {
        if (event.button !== 1) return;
        event.preventDefault();
        closeTab(props.id);
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        props.onMenu(event, name());
      }}
    >
      <span class="ntab__name">{name()}</span>
      <TabLang path={tab()?.path} root={workspace.vault} />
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

interface NoteStripMenuState {
  x: number;
  y: number;
  tabId: string;
  title: string;
}

/** 标签右键菜单：笔记自动保存，"关闭"就是直接关，不需要博客那种脏标签拦截。 */
function StripMenu(props: { menu: NoteStripMenuState | null; ids: string[]; onDone: () => void }) {
  const items = (tabId: string): TabMenuItem[] => {
    const at = props.ids.indexOf(tabId);
    const tab = workspace.tabs[tabId];
    return [
      {
        label: t("export.action"),
        disabled: !isDesktop || !tab || !tab.path || tab.kind !== "note",
        run: () => openNotesExport(tabId),
      },
      { label: t("ctx.closeTab"), run: () => closeTab(tabId) },
      {
        label: t("ctx.closeOthers"),
        disabled: props.ids.length <= 1,
        run: () => closeOthers(tabId),
      },
      {
        label: t("ctx.closeRight"),
        disabled: at < 0 || at === props.ids.length - 1,
        run: () => closeRight(tabId),
      },
    ];
  };

  return (
    <Show when={props.menu}>
      {(state) => (
        <TabMenu
          x={state().x}
          y={state().y}
          title={state().title}
          items={items(state().tabId)}
          onDone={props.onDone}
        />
      )}
    </Show>
  );
}

/** 一条标签条：拖动时被拖的那一篇从条上摘下，落点位置放一个同形的替身，
 *  其它标签滑过去。滚轮横向浏览与博客同一条实现（`stripScroll`）。 */
function Strip(props: {
  leafId: string;
  ids: string[];
  active: string | null;
  insert: number | null;
}) {
  const [menu, setMenu] = createSignal<NoteStripMenuState | null>(null);

  let list: HTMLDivElement | undefined;
  const signature = () =>
    props.ids
      .map((id) => {
        const tab = workspace.tabs[id];
        const name = tabName(tab?.path ?? null);
        return `${id}:${name}:${tab?.dirty ? 1 : 0}:${id === props.active ? 1 : 0}`;
      })
      .join("|");
  // 触发键返回字符串：落点信号每帧都换对象，用数组会让 FLIP 在拖拽时反复重跑
  useFlip(
    () => list,
    () => `${signature()}|${props.insert ?? ""}`,
  );
  useReveal(
    () => list,
    () => props.active,
    "ntab is-on",
  );

  return (
    <div
      class="ntabs__list"
      role="tablist"
      aria-label={t("tab.list")}
      data-leaf={props.leafId}
      ref={(el) => {
        list = el;
        attachStrip(el);
      }}
    >
      <For each={props.ids}>
        {(id, index) => (
          <>
            <Show when={props.insert === index()}>
              <TabGhost />
            </Show>
            <Tab
              id={id}
              index={index()}
              active={id === props.active}
              onMenu={(event, name) =>
                setMenu({ x: event.clientX, y: event.clientY, tabId: id, title: name })
              }
            />
          </>
        )}
      </For>
      <Show when={props.insert === props.ids.length}>
        <TabGhost />
      </Show>

      <StripMenu menu={menu()} ids={props.ids} onDone={() => setMenu(null)} />
    </div>
  );
}

/** 标签条右端：这一栏自己的视图开关（只在分屏时出现）、新建笔记、整栏关掉。
 *
 *  视图开关与顶栏那组是同一套控件、同一份选项，区别只有作用范围：顶栏改所有窗格，
 *  这里只改这一栏。单栏时顶栏那组就是它，不再重复摆一个。 */
function Actions(props: { leafId: string; single: boolean }) {
  const tab = () => {
    const leaf = findLeaf(workspace.layout, props.leafId);
    return leaf?.active ? (workspace.tabs[leaf.active] ?? null) : null;
  };

  return (
    <div class="ntabs__actions">
      <Show when={!props.single && tab()}>
        <ViewPicker
          class="ui-hit ui-icon-btn"
          value={tab()?.mode ?? "wysiwyg"}
          options={NOTES_VIEWS}
          onPick={(mode) => {
            const target = tab();
            if (target) setTabMode(target.id, mode);
          }}
        />
      </Show>
      <IconButton
        label={t("notes.tab.open")}
        onClick={() => {
          focusLeaf(props.leafId);
          void pickNote();
        }}
      >
        <IconNote size={14} />
      </IconButton>
      <IconButton
        label={t("notes.tree.newNote")}
        onClick={() => {
          focusLeaf(props.leafId);
          openNewNote();
        }}
      >
        <IconPlus size={14} />
      </IconButton>
      <Show when={!props.single}>
        <IconButton label={t("notes.cmd.closePane")} onClick={() => closeLeaf(props.leafId)}>
          <IconX size={13} />
        </IconButton>
      </Show>
    </div>
  );
}

/** 正文块按需加载：它把编辑器与 markdown 渲染一起拖进来，
 *  入口不该为它等一次下载。fallback 保持同样的布局，避免高度跳一下。 */
const LeafBody = Async("chunk:notes-leaf", chunk.notesLeaf, () => <div class="nleaf__body" />);

/** 一个叶子：标签条 + 编辑区（或空态）。
 *
 *  标签条上的拖拽与博客同一套手感（抬起、跟手、落位），落点则按布局树算：
 *  条上换位、跨叶子搬运、拖到叶子边缘开分屏。 */
export function Leaf(props: { leafId: string }) {
  const leaf = createMemo(() => findLeaf(workspace.layout, props.leafId));
  // 被拖的那一篇从条上摘下来：其它标签因此真的让开，而不是等松手才重排
  const ids = createMemo(() => (leaf()?.tabs ?? []).filter((id) => id !== draggingTab()));
  const active = createMemo(() => leaf()?.active ?? null);
  // dropTarget 只在拖动期间有值（拖标签或从树里拖文件），它本身就是"有东西在手上"的判据
  const insert = () => {
    const at = dropTarget();
    return at?.kind === "insert" && at.leafId === props.leafId ? at.index : null;
  };

  return (
    <section
      class="nleaf"
      data-leaf={props.leafId}
      classList={{
        "is-active": workspace.activeLeaf === props.leafId,
        "is-drop": dropTarget()?.leafId === props.leafId,
      }}
      onPointerDown={() => focusLeaf(props.leafId)}
    >
      <div class="ntabs">
        <Strip leafId={props.leafId} ids={ids()} active={active()} insert={insert()} />
        <Actions leafId={props.leafId} single={collectLeaves(workspace.layout).length <= 1} />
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
