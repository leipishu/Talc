import { For, Show, createMemo, createSignal } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { ModeId } from "../../app/modes/types";
import { showToast } from "../../app/store";
import { workspaces } from "../../app/workspaces";
import type { WorkspaceEntry } from "../../app/workspaces";
import { t } from "../../i18n";
import { useDismiss } from "../dismiss";
import { IconChevronDown, IconFolder, IconNote } from "../icons";

/** 顶栏的「换根」下拉：先给最近打开过的同类目标，最底下才是系统对话框。
 *
 *  三个模式的单位不同：笔记与博客的条目是目录，简单模式的条目是一篇文件。
 *  条目直接取 `workspaces` 的历史并按模式过滤，不另存一份列表；点开走
 *  `openWorkspaceAt`，与启动台共用同一条打开链路。
 *
 *  浮层复用 `.mode-menu` 的样式，不新增类名：两处下拉是同一个视觉契约。 */
interface RootMenuProps {
  mode: () => ModeId | null;
  name: () => string;
  title: () => string;
  /** 当前根的绝对路径（简单模式是活动文件），用来标记列表里的当前项 */
  current: () => string | null;
  triggerClass: string;
  nameClass: string;
  openLabel: (mode: ModeId) => string;
  onOpen: (mode: ModeId) => void;
}

function samePath(a: string | null, b: string): boolean {
  if (!a) return false;
  return a.replace(/\\/g, "/") === b.replace(/\\/g, "/");
}

function iconOf(mode: ModeId) {
  return mode === "simple" ? IconNote : IconFolder;
}

function EntryItem(props: {
  entry: WorkspaceEntry;
  active: boolean;
  onPick: (entry: WorkspaceEntry) => void;
}) {
  return (
    <button
      class="mode-menu__item"
      classList={{ "is-on": props.active }}
      role="menuitem"
      title={props.entry.root}
      onClick={() => props.onPick(props.entry)}
    >
      <Dynamic component={iconOf(props.entry.mode)} size={14} />
      <span>{props.entry.name}</span>
    </button>
  );
}

function OpenItem(props: { mode: ModeId; label: string; onPick: (mode: ModeId) => void }) {
  return (
    <button class="mode-menu__item" role="menuitem" onClick={() => props.onPick(props.mode)}>
      <Dynamic component={iconOf(props.mode)} size={14} />
      <span>{props.label}</span>
    </button>
  );
}

export function RootMenu(props: RootMenuProps) {
  const [open, setOpen] = createSignal(false);
  let root: HTMLDivElement | undefined;
  const close = () => setOpen(false);

  useDismiss(close, { active: open, keep: () => [root] });

  const entries = createMemo<WorkspaceEntry[]>(() => {
    const mode = props.mode();
    if (!mode) return [];
    return workspaces()
      .filter((entry) => entry.mode === mode)
      .sort((a, b) => b.lastUsed - a.lastUsed);
  });

  const choose = (entry: WorkspaceEntry) => {
    close();
    // 已经在这个根上：重复打开只会清掉当前标签与布局
    if (samePath(props.current(), entry.root)) return;
    // 打开工作区的链路会拖进博客会话与文档模块，按需加载，别让笔记顶栏背上它
    void import("../../app/openWorkspace")
      .then(({ openWorkspaceAt }) => openWorkspaceAt(entry.mode, entry.root))
      .catch(() => showToast(t("launcher.pickFailed")));
  };

  const pick = (mode: ModeId) => {
    close();
    props.onOpen(mode);
  };

  return (
    <div class="mode-menu" ref={(el) => (root = el)}>
      <button
        class={props.triggerClass}
        title={props.title()}
        aria-haspopup="menu"
        aria-expanded={open()}
        onClick={() => setOpen(!open())}
      >
        <span class={props.nameClass}>{props.name()}</span>
        <IconChevronDown size={10} />
      </button>

      <Show when={open()}>
        <div class="mode-menu__pop" role="menu">
          <Show when={entries().length > 0}>
            <For each={entries()}>
              {(entry) => (
                <EntryItem
                  entry={entry}
                  active={samePath(props.current(), entry.root)}
                  onPick={choose}
                />
              )}
            </For>
            <div class="mode-menu__rule" />
          </Show>
          <Show when={props.mode()}>
            {(mode) => <OpenItem mode={mode()} label={props.openLabel(mode())} onPick={pick} />}
          </Show>
        </div>
      </Show>
    </div>
  );
}
