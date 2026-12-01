import { For, Show } from "solid-js";
import { openFolder, readInto } from "../app/document";
import { useMode } from "../app/modes/context";
import { vault } from "../app/vault";
import { isDesktop } from "../ipc";
import { IconChevron } from "./icons";

interface Row {
  name: string;
  kind: "dir" | "file";
  depth: number;
  path: string;
}

function rows(nodes: { name: string; kind: "dir" | "file"; depth: number; path: string }[]): Row[] {
  return nodes.map((node) => ({
    name: node.name,
    kind: node.kind,
    depth: node.depth,
    path: node.path,
  }));
}

export function FileTree() {
  const ctx = useMode();
  const nodes = () => rows(vault()?.nodes ?? []);

  return (
    <div class="tree">
      <Show
        when={ctx.session.root}
        fallback={
          <div class="panel-empty">
            <p>还没有打开 vault。</p>
            <button class="btn" onClick={() => void openFolder()}>
              打开文件夹
            </button>
          </div>
        }
      >
        <Show when={nodes().length > 0} fallback={<p class="bl-empty">这个文件夹里还没有文件。</p>}>
          <For each={nodes()}>
            {(node) => (
              <div
                class="node"
                classList={{ "is-on": node.path === ctx.session.docPath }}
                style={{ "padding-left": `${6 + node.depth * 12}px` }}
                onClick={() => {
                  if (node.kind === "file") void readInto(node.path);
                }}
                title={isDesktop ? node.path : undefined}
                data-menu={node.kind === "file" ? "file" : undefined}
                data-path={node.kind === "file" ? node.path : undefined}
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
      </Show>
    </div>
  );
}
