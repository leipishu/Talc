import { For, Show, createResource } from "solid-js";
import { docPath, loadDocument, showToast, vaultRoot } from "../app/store";
import { findBacklinks, isDesktop, readDocument } from "../ipc";

function target(): string {
  const path = docPath();
  if (!path) return "";
  const name = path.split(/[\\/]/).pop() ?? "";
  return name.replace(/\.mdx?$/, "");
}

async function openReference(root: string, relative: string): Promise<void> {
  const separator = root.endsWith("/") || root.endsWith("\\") ? "" : "/";
  const full = `${root}${separator}${relative}`;
  try {
    loadDocument(full, await readDocument(full));
  } catch (error) {
    showToast(`打开失败：${(error as { code?: string }).code ?? "unknown"}`);
  }
}

export function Backlinks() {
  const [items] = createResource(
    () => [vaultRoot(), target()] as const,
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
                  const root = vaultRoot();
                  if (root) void openReference(root, item.path);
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
