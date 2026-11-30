import { For } from "solid-js";
import { TREE } from "../doc/sample";
import { IconChevron, IconPlus } from "./icons";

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
        <For each={TREE}>
          {(node) => (
            <div
              class="node"
              classList={{ "is-on": node.active }}
              style={{ "padding-left": `${6 + node.depth * 12}px` }}
            >
              {node.kind === "dir" ? (
                <span
                  class="node__chev"
                  style={{ transform: node.open === false ? "rotate(-90deg)" : "none" }}
                >
                  <IconChevron size={10} />
                </span>
              ) : (
                <span style={{ width: "12px", "flex-shrink": 0 }} />
              )}
              <span class="node__name">{node.name}</span>
              {node.flag ? <span class="node__flag">{node.flag}</span> : null}
            </div>
          )}
        </For>
      </div>
      <div class="sb-foot">
        <span class="sb-meta">Hexo 站点</span>
        <span class="sb-meta sb-meta--accent">已识别</span>
      </div>
    </aside>
  );
}
