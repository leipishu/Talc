import { For, Show } from "solid-js";
import { openFolder } from "../app/document";
import { loadDocument, setSidebarView, showToast, sidebarView, vaultRoot } from "../app/store";
import { vault } from "../app/vault";
import { TREE } from "../doc/sample";
import { isDesktop, readDocument } from "../ipc";
import { Backlinks } from "./Backlinks";
import { GitPanel } from "./GitPanel";
import { IconChevron, IconFolder } from "./icons";

interface Row {
  name: string;
  kind: "dir" | "file";
  depth: number;
  path?: string;
  active?: boolean;
}

function rows(): Row[] {
  const data = vault();
  if (!data) return TREE;
  return data.nodes.map((node) => ({
    name: node.name,
    kind: node.kind,
    depth: node.depth,
    path: node.path,
  }));
}

async function openNode(node: Row): Promise<void> {
  if (node.kind !== "file" || !node.path) return;
  try {
    loadDocument(node.path, await readDocument(node.path));
  } catch (error) {
    showToast(`打开失败：${(error as { code?: string }).code ?? "unknown"}`);
  }
}

const VIEWS = [
  { id: "files" as const, label: "文件" },
  { id: "git" as const, label: "Git" },
  { id: "links" as const, label: "反链" },
];

function Head() {
  return (
    <div class="sb-head">
      <div class="sb-switch">
        <For each={VIEWS}>
          {(view) => (
            <button
              classList={{ "is-on": sidebarView() === view.id }}
              onClick={() => setSidebarView(view.id)}
            >
              {view.label}
            </button>
          )}
        </For>
      </div>
      <button class="icon-btn" title="打开文件夹" onClick={() => void openFolder()}>
        <IconFolder size={13} />
      </button>
    </div>
  );
}

function Foot() {
  const site = () => vault()?.site ?? null;
  return (
    <div class="sb-foot">
      <span class="sb-meta">{site()?.name ?? (vaultRoot() ? "未识别站点" : "未打开文件夹")}</span>
      <Show when={site()} fallback={<span class="sb-meta">手动模式</span>}>
        {(profile) => <span class="sb-meta sb-meta--accent">{profile().marker}</span>}
      </Show>
    </div>
  );
}

export function Sidebar() {
  return (
    <aside class="sidebar">
      <Head />

      <Show when={sidebarView() === "files"}>
        <div class="tree">
          <For each={rows()}>
            {(node) => (
              <div
                class="node"
                classList={{ "is-on": node.active }}
                style={{ "padding-left": `${6 + node.depth * 12}px` }}
                onClick={() => void openNode(node)}
                title={isDesktop ? node.path : undefined}
              >
                <Show
                  when={node.kind === "dir"}
                  fallback={<span class="node__chev node__chev--empty" />}
                >
                  <span class="node__chev">
                    <IconChevron size={10} />
                  </span>
                </Show>
                <span class="node__name">{node.name}</span>
              </div>
            )}
          </For>
        </div>
      </Show>

      <Show when={sidebarView() === "git"}>
        <div class="tree">
          <GitPanel />
        </div>
      </Show>

      <Show when={sidebarView() === "links"}>
        <div class="tree">
          <Backlinks />
        </div>
      </Show>

      <Foot />
    </aside>
  );
}
