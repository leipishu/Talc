import { For } from "solid-js";
import { openFolder } from "../app/document";
import { enterRoute, type Route } from "../app/store";

const MODES: { id: Exclude<Route, "home">; title: string; desc: string; recent: string }[] = [
  {
    id: "blog",
    title: "博客",
    desc: "写文章、发布。文章是这里的一等公民。",
    recent: "leipishu.com",
  },
  { id: "notes", title: "笔记", desc: "长期积累，靠双向链接连起来。", recent: "my-vault" },
  { id: "simple", title: "简单", desc: "开一个文件，写完就走。", recent: "草稿.md" },
];

export function Launcher() {
  return (
    <div class="launcher">
      <div class="launcher__inner">
        <p class="launcher__label">继续上次</p>
        <button class="resume-card" onClick={() => enterRoute("blog")}>
          <span class="resume-card__name">leipishu.com</span>
          <span class="resume-card__mode">博客</span>
          <span class="resume-card__stats">
            3 篇草稿
            <br />2 处未提交
          </span>
        </button>

        <div class="cards">
          <For each={MODES}>
            {(item) => (
              <button class="mode-card" onClick={() => enterRoute(item.id)}>
                <span class="mode-card__title">{item.title}</span>
                <span class="mode-card__desc">{item.desc}</span>
                <span class="mode-card__recent">最近 {item.recent}</span>
              </button>
            )}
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
