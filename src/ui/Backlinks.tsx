import { For, Show, createResource } from "solid-js";
import { readInto } from "../app/document";
import { useMode } from "../app/modes/context";
import { findBacklinks, isDesktop } from "../ipc";

function baseName(path: string | null): string {
  if (!path) return "";
  const name = path.split(/[\\/]/).pop() ?? "";
  return name.replace(/\.mdx?$/, "");
}

function join(root: string, relative: string): string {
  const separator = root.endsWith("/") || root.endsWith("\\") ? "" : "/";
  return `${root}${separator}${relative}`;
}

export function Backlinks() {
  const ctx = useMode();
  const target = () => baseName(ctx.session.docPath);

  const [items] = createResource(
    () => [ctx.session.root, target()] as const,
    async ([root, name]) => {
      if (!isDesktop || !root || !name) return [];
      try {
        return await findBacklinks(root, name);
      } catch {
        return [];
      }
    },
  );

  return (
    <div class="bl">
      <div class="bl-head">
        指向 <b>{target() || "—"}</b> 的引用
      </div>
      <Show
        when={(items() ?? []).length > 0}
        fallback={<p class="bl-empty">没有其他笔记链接到这一篇。</p>}
      >
        <ul class="bl-list">
          <For each={items() ?? []}>
            {(item) => (
              <li
                onClick={() => {
                  const root = ctx.session.root;
                  if (root) void readInto(join(root, item.path));
                }}
              >
                <span class="bl-path">
                  {item.path}
                  <span class="bl-line">:{item.line}</span>
                </span>
                <span class="bl-text">{item.text}</span>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </div>
  );
}
