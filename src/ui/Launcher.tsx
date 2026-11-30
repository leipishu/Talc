import { For, Show } from "solid-js";
import { openFolder } from "../app/document";
import { lastRoot, recentFor } from "../app/recent";
import { enterRoute, type Route } from "../app/store";

const MODES: { id: Exclude<Route, "home">; title: string; desc: string }[] = [
  { id: "blog", title: "博客", desc: "写文章、发布。文章是这里的一等公民。" },
  { id: "notes", title: "笔记", desc: "长期积累，靠双向链接连起来。" },
  { id: "simple", title: "简单", desc: "开一个文件，写完就走。" },
];

const LABEL: Record<Exclude<Route, "home">, string> = {
  blog: "博客",
  notes: "笔记",
  simple: "简单",
};

function baseName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

export function Launcher() {
  const last = () => lastRoot();

  return (
    <div class="launcher">
      <div class="launcher__inner">
        <Show
          when={last()}
          fallback={
            <>
              <p class="launcher__label">还没有打开过任何仓库</p>
              <div class="launcher__spacer" />
            </>
          }
        >
          {(entry) => (
            <>
              <p class="launcher__label">继续上次</p>
              <button class="resume-card" onClick={() => enterRoute(entry().route)}>
                <span class="resume-card__name">{baseName(entry().root)}</span>
                <span class="resume-card__mode">{LABEL[entry().route]}</span>
              </button>
            </>
          )}
        </Show>

        <div class="cards">
          <For each={MODES}>
            {(item) => {
              const recent = () => recentFor(item.id)[0];
              return (
                <button class="mode-card" onClick={() => enterRoute(item.id)}>
                  <span class="mode-card__title">{item.title}</span>
                  <span class="mode-card__desc">{item.desc}</span>
                  <span class="mode-card__recent">
                    {recent() ? `最近 ${baseName(recent())}` : "还没有打开过"}
                  </span>
                </button>
              );
            }}
          </For>
        </div>

        <div class="launcher__foot">
          <span>v0.0.0 · 预览版</span>
          <button class="launcher__open" onClick={() => void openFolder()}>
            打开其他文件夹…
          </button>
        </div>
      </div>
    </div>
  );
}
