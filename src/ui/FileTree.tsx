import { For, Show } from "solid-js";
import { loadDocument, showToast, vaultRoot } from "../app/store";
import { vault } from "../app/vault";
import { TREE } from "../doc/sample";
import { isDesktop, readDocument } from "../ipc";
import { IconChevron } from "./icons";

interface Row {
  name: string;
  kind: "dir" | "file";
  depth: number;
  path?: string;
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

export function FileTree() {
  return (
    <div class="tree">
      <Show when={vaultRoot()} fallback={<p class="bl-empty">还没有打开文件夹。</p>}>
        <For each={rows()}>
          {(node) => (
            <div
              class="node"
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
      </Show>
    </div>
  );
}
