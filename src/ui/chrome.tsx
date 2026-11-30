import { For, Show } from "solid-js";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  dirty,
  enterRoute,
  fileName,
  mode,
  route,
  setMode,
  setSidebarView,
  setTheme,
  showToast,
  text,
  theme,
  vaultRoot,
  type Route,
  type ViewMode,
} from "../app/store";
import { t } from "../i18n";
import { isDesktop } from "../ipc";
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

const MODES: ViewMode[] = ["source", "live", "split"];

const ROUTE_LABEL: Record<Route, string> = {
  home: "Talc",
  blog: "博客",
  notes: "笔记",
  simple: "简单",
};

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
    <button class="crumbs" onClick={() => enterRoute("home")} title="返回启动台">
      <b>{ROUTE_LABEL[route()]}</b>
      <Show when={route() !== "home" && vaultRoot()}>
        {(root) => (
          <>
            <IconChevron size={9} />
            <span>{root()}</span>
          </>
        )}
      </Show>
    </button>
  );
}

function ModeSwitch() {
  return (
    <div class="seg" role="tablist" aria-label="视图模式">
      <For each={MODES}>
        {(id) => (
          <button
            class="seg__item"
            classList={{ "is-on": mode() === id }}
            role="tab"
            aria-selected={mode() === id}
            onClick={() => setMode(id)}
          >
            {t(`mode.${id}`)}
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
  const win = () => (isDesktop ? getCurrentWindow() : null);
  const run = (action: () => Promise<void>) => {
    action().catch((error: unknown) => showToast(`窗口操作失败：${String(error)}`));
  };

  return (
    <div class="win">
      <button
        class="win-btn"
        aria-label="最小化"
        onClick={() => {
          const target = win();
          if (target) run(() => target.minimize());
        }}
      >
        <IconMinus size={10} />
      </button>
      <button
        class="win-btn"
        aria-label="最大化"
        onClick={() => {
          const target = win();
          if (target) run(() => target.toggleMaximize());
        }}
      >
        <IconSquare size={10} />
      </button>
      <button
        class="win-btn win-btn--close"
        aria-label="关闭"
        onClick={() => {
          const target = win();
          if (target) run(() => target.close());
        }}
      >
        <IconX size={10} />
      </button>
    </div>
  );
}

export function TitleBar() {
  return (
    <header class="titlebar" data-tauri-drag-region>
      <div class="tb-left" data-tauri-drag-region>
        <Brand />
        <Crumbs />
        <Show when={route() !== "home"}>
          <span class="crumbs__sep">
            <IconChevron size={9} />
          </span>
          <span class="doc-name">{fileName()}</span>
          <Show when={dirty()}>
            <span class="crumbs__dirty" title="有未保存修改" />
          </Show>
        </Show>
      </div>
      <div class="tb-center" data-tauri-drag-region>
        <Show when={route() !== "home" && route() !== "simple"}>
          <ModeSwitch />
        </Show>
      </div>
      <div class="tb-right">
        <Show when={route() !== "home"}>
          <Actions />
        </Show>
        <WindowControls />
      </div>
    </header>
  );
}

const RAIL: { id: Exclude<Route, "home">; icon: typeof IconNote; label: string }[] = [
  { id: "notes", icon: IconNote, label: "笔记" },
  { id: "blog", icon: IconGlobe, label: "博客" },
  { id: "simple", icon: IconPen, label: "简单" },
];

export function Rail() {
  return (
    <nav class="rail" aria-label="工作模式">
      <For each={RAIL}>
        {(item) => (
          <button
            class="rail__item"
            classList={{ "is-on": route() === item.id }}
            title={item.label}
            onClick={() => enterRoute(item.id)}
          >
            <item.icon size={17} />
          </button>
        )}
      </For>
      <div class="rail__sep" />
      <button class="rail__item" title="搜索" onClick={() => setSidebarView("files")}>
        <IconSearch size={17} />
      </button>
      <button class="rail__item" title="大纲" onClick={() => setSidebarView("outline")}>
        <IconList size={17} />
      </button>
      <button class="rail__item" title="反向链接" onClick={() => setSidebarView("links")}>
        <IconLinks size={17} />
      </button>
      <div class="rail__fill" />
      <button class="rail__item" title="返回启动台" onClick={() => enterRoute("home")}>
        <IconChevron size={17} />
      </button>
    </nav>
  );
}

export function Tabs() {
  return (
    <div class="tabs" role="tablist">
      <div class="tab is-on" role="tab">
        <Show when={dirty()}>
          <span class="tab__dot" />
        </Show>
        <span class="tab__name">{fileName().replace(/\.mdx?$/, "")}</span>
        <span class="tab__ext">{fileName().endsWith(".mdx") ? ".mdx" : ".md"}</span>
        <button class="tab__close" aria-label="关闭标签">
          <IconX size={9} />
        </button>
      </div>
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
        <span class="sb-item sb-item--mod">{t("status.changed", { count: 3 })}</span>
        <span class="sb-item">{t("status.unstaged")}</span>
      </div>
      <div class="sb-group">
        <span class="sb-item">{t("status.words", { count: words() })}</span>
        <span class="sb-item">
          {t("status.minutes", { count: Math.max(1, Math.ceil(words() / 400)) })}
        </span>
        <span class="sb-item">UTF-8</span>
        <span class="sb-item">LF</span>
      </div>
    </footer>
  );
}
