import { For, Show } from "solid-js";
import { mode, setMode, setTheme, text, theme, type ViewMode } from "../app/store";
import {
  IconBranch,
  IconChevron,
  IconGlobe,
  IconList,
  IconLinks,
  IconMinus,
  IconMoon,
  IconNote,
  IconPen,
  IconSearch,
  IconSquare,
  IconSun,
  IconX,
} from "./icons";

const FILE_NAME = "为什么我又写了一个编辑器.md";

const MODES: { id: ViewMode; label: string }[] = [
  { id: "source", label: "源码" },
  { id: "live", label: "写作" },
  { id: "split", label: "比对" },
];

function Brand() {
  return (
    <span class="brand" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 18 18">
        <circle cx="3" cy="9" r="1.7" fill="#e0a458" />
        <path
          d="M5 7.9h10M5 9h10M5 10.1h10"
          stroke="currentColor"
          stroke-width="1.4"
          stroke-linecap="round"
        />
      </svg>
    </span>
  );
}

function Crumbs() {
  return (
    <nav class="crumbs" aria-label="路径">
      <span>leipishu.com</span>
      <IconChevron size={9} />
      <span>source</span>
      <IconChevron size={9} />
      <span>_posts</span>
      <IconChevron size={9} />
      <b>{FILE_NAME}</b>
    </nav>
  );
}

function ModeSwitch() {
  return (
    <div class="seg" role="tablist" aria-label="视图模式">
      <For each={MODES}>
        {(item) => (
          <button
            class="seg__item"
            classList={{ "is-on": mode() === item.id }}
            role="tab"
            aria-selected={mode() === item.id}
            onClick={() => setMode(item.id)}
          >
            {item.label}
          </button>
        )}
      </For>
    </div>
  );
}

function Actions() {
  return (
    <>
      <button
        class="icon-btn"
        title={theme() === "dark" ? "切换到浅色" : "切换到深色"}
        onClick={() => setTheme(theme() === "dark" ? "light" : "dark")}
      >
        <Show when={theme() === "dark"} fallback={<IconSun />}>
          <IconMoon />
        </Show>
      </button>
      <button class="icon-btn" title="Git 变更">
        <IconBranch />
        <span class="badge">3</span>
      </button>
    </>
  );
}

function WindowControls() {
  return (
    <div class="win">
      <button class="win-btn" aria-label="最小化">
        <IconMinus size={10} />
      </button>
      <button class="win-btn" aria-label="最大化">
        <IconSquare size={10} />
      </button>
      <button class="win-btn win-btn--close" aria-label="关闭">
        <IconX size={10} />
      </button>
    </div>
  );
}

export function TitleBar() {
  return (
    <header class="titlebar">
      <div class="tb-left">
        <Brand />
        <Crumbs />
      </div>
      <div class="tb-center">
        <ModeSwitch />
      </div>
      <div class="tb-right">
        <Actions />
        <WindowControls />
      </div>
    </header>
  );
}

const RAIL = [
  { icon: IconNote, label: "笔记" },
  { icon: IconGlobe, label: "博客" },
  { icon: IconPen, label: "简单" },
];

export function Rail() {
  return (
    <nav class="rail" aria-label="工作模式">
      <For each={RAIL}>
        {(item, index) => (
          <button class="rail__item" classList={{ "is-on": index() === 1 }} title={item.label}>
            <item.icon size={17} />
          </button>
        )}
      </For>
      <div class="rail__sep" />
      <button class="rail__item" title="搜索">
        <IconSearch size={17} />
      </button>
      <button class="rail__item" title="大纲">
        <IconList size={17} />
      </button>
      <button class="rail__item" title="反向链接">
        <IconLinks size={17} />
      </button>
      <div class="rail__fill" />
    </nav>
  );
}

const TABS = ["为什么我又写了一个编辑器", "用 CodeMirror 还是自己写", "前端设计笔记"];

export function Tabs() {
  return (
    <div class="tabs" role="tablist">
      <For each={TABS}>
        {(name, index) => (
          <div class="tab" classList={{ "is-on": index() === 0 }} role="tab">
            <Show when={index() === 0}>
              <span class="tab__dot" />
            </Show>
            <span class="tab__name">{name}</span>
            <span class="tab__ext">.md</span>
            <button class="tab__close" aria-label="关闭标签">
              <IconX size={9} />
            </button>
          </div>
        )}
      </For>
    </div>
  );
}

function countWords(src: string): number {
  const cjk = src.match(/[\u4e00-\u9fa5]/g)?.length ?? 0;
  const latin = src.match(/[A-Za-z0-9]+/g)?.length ?? 0;
  return cjk + latin;
}

export function StatusBar() {
  const words = () => countWords(text());
  return (
    <footer class="statusbar">
      <div class="sb-group">
        <span class="sb-item sb-item--branch">
          <IconBranch size={11} />
          main
        </span>
        <span class="sb-item sb-item--mod">3 处变更</span>
        <span class="sb-item">未暂存</span>
      </div>
      <div class="sb-group">
        <span class="sb-item">
          <b>{words().toLocaleString("zh-CN")}</b> 字
        </span>
        <span class="sb-item">约 {Math.max(1, Math.ceil(words() / 400))} 分钟</span>
        <span class="sb-item">UTF-8</span>
        <span class="sb-item">LF</span>
      </div>
    </footer>
  );
}
