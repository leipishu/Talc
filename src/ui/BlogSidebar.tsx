import { For, createSignal } from "solid-js";
import { openFolder } from "../app/document";
import { showToast } from "../app/store";
import { ArticleList } from "./ArticleList";
import { CheckPanel } from "./CheckPanel";
import { GitPanel } from "./GitPanel";
import { SidebarFoot } from "./SidebarFoot";
import { IconFolder, IconPlus } from "./icons";

const TABS = [
  { id: "articles" as const, label: "文章" },
  { id: "git" as const, label: "Git" },
  { id: "check" as const, label: "检查" },
];

export function BlogSidebar() {
  const [tab, setTab] = createSignal<"articles" | "git" | "check">("articles");

  return (
    <>
      <div class="sb-head">
        <div class="sb-switch">
          <For each={TABS}>
            {(item) => (
              <button classList={{ "is-on": tab() === item.id }} onClick={() => setTab(item.id)}>
                {item.label}
              </button>
            )}
          </For>
        </div>
        <div class="sb-actions">
          <button class="icon-btn" title="新建文章" onClick={() => showToast("新建文章待实现")}>
            <IconPlus size={13} />
          </button>
          <button class="icon-btn" title="打开文件夹" onClick={() => void openFolder()}>
            <IconFolder size={13} />
          </button>
        </div>
      </div>

      {tab() === "articles" && <ArticleList />}
      {tab() === "git" && (
        <div class="tree">
          <GitPanel />
        </div>
      )}
      {tab() === "check" && <CheckPanel />}

      <SidebarFoot />
    </>
  );
}
