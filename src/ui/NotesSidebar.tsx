import { For, Show } from "solid-js";
import { openFolder } from "../app/document";
import { setSidebarView, sidebarView, type SidebarView } from "../app/store";
import { Backlinks } from "./Backlinks";
import { FileTree } from "./FileTree";
import { Outline } from "./Outline";
import { SearchPanel } from "./SearchPanel";
import { SidebarFoot } from "./SidebarFoot";
import { IconFolder } from "./icons";

const PANELS: { id: SidebarView; label: string }[] = [
  { id: "files", label: "文件" },
  { id: "search", label: "搜索" },
  { id: "outline", label: "大纲" },
  { id: "links", label: "反链" },
];

export function NotesSidebar() {
  return (
    <>
      <div class="sb-head">
        <div class="sb-switch">
          <For each={PANELS}>
            {(panel) => (
              <button
                classList={{ "is-on": sidebarView() === panel.id }}
                onClick={() => setSidebarView(panel.id)}
              >
                {panel.label}
              </button>
            )}
          </For>
        </div>
        <button class="icon-btn" title="打开文件夹" onClick={() => void openFolder()}>
          <IconFolder size={13} />
        </button>
      </div>

      <Show when={sidebarView() === "files"}>
        <FileTree />
      </Show>
      <Show when={sidebarView() === "search"}>
        <div class="tree">
          <SearchPanel />
        </div>
      </Show>
      <Show when={sidebarView() === "outline"}>
        <div class="tree">
          <Outline />
        </div>
      </Show>
      <Show when={sidebarView() === "links"}>
        <div class="tree">
          <Backlinks />
        </div>
      </Show>

      <SidebarFoot />
    </>
  );
}
