import { For, Show } from "solid-js";
import { vault } from "../app/vault";
import { TREE } from "../doc/sample";
import { IconChevron, IconPlus } from "./icons";

interface Row {
  name: string;
  kind: "dir" | "file";
  depth: number;
  active?: boolean;
  flag?: string;
}

function rows(): Row[] {
  const data = vault();
  if (!data) return TREE;
  return data.nodes.map((node) => ({
    name: node.name,
    kind: node.kind,
    depth: node.depth,
    active: node.kind === "file" && node.name.endsWith(".md"),
  }));
}

function Foot() {
  const site = () => vault()?.site ?? null;
  return (
    <div class="sb-foot">
      <span class="sb-meta">{site()?.name ?? "未识别站点"}</span>
      <Show when={site()} fallback={<span class="sb-meta">手动模式</span>}>
        {(profile) => <span class="sb-meta sb-meta--accent">{profile().marker}</span>}
      </Show>
    </div>
  );
}

export function Sidebar() {
  return (
    <aside class="sidebar">
      <div class="sb-head">
        <span class="sb-title">资源管理器</span>
        <button class="icon-btn" title="新建文件">
          <IconPlus size={13} />
        </button>
      </div>
      <div class="tree">
        <For each={rows()}>
          {(node) => (
            <div
              class="node"
              classList={{ "is-on": node.active }}
              style={{ "padding-left": `${6 + node.depth * 12}px` }}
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
              <Show when={node.flag}>{(flag) => <span class="node__flag">{flag()}</span>}</Show>
            </div>
          )}
        </For>
      </div>
      <Foot />
    </aside>
  );
}
