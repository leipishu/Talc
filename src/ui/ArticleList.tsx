import { For, Show, createResource } from "solid-js";
import { openFolder } from "../app/document";
import { loadDocument, showToast, vaultRoot } from "../app/store";
import { isDesktop, listArticles, readDocument, type Article } from "../ipc";

function join(root: string, relative: string): string {
  const separator = root.endsWith("/") || root.endsWith("\\") ? "" : "/";
  return `${root}${separator}${relative}`;
}

async function openArticle(article: Article): Promise<void> {
  const root = vaultRoot();
  if (!root) return;
  const full = join(root, article.path);
  try {
    loadDocument(full, await readDocument(full));
  } catch (error) {
    showToast(`打开失败：${(error as { code?: string }).code ?? "unknown"}`);
  }
}

function Group(props: { label: string; items: Article[] }) {
  return (
    <Show when={props.items.length > 0}>
      <div class="art-group">
        {props.label} {props.items.length}
      </div>
      <For each={props.items}>
        {(article) => (
          <button class="art-item" onClick={() => void openArticle(article)} title={article.path}>
            <span class="art-title">{article.title || "无标题"}</span>
            <span class="art-meta">{article.date.slice(0, 10)}</span>
          </button>
        )}
      </For>
    </Show>
  );
}

export function ArticleList() {
  const [articles] = createResource(vaultRoot, async (root) => {
    if (!isDesktop || !root) return [];
    try {
      return await listArticles(root);
    } catch {
      return [];
    }
  });

  const drafts = () => (articles() ?? []).filter((article) => article.draft);
  const published = () => (articles() ?? []).filter((article) => !article.draft);

  return (
    <Show
      when={vaultRoot()}
      fallback={
        <div class="art-empty">
          <p>还没有打开博客仓库。</p>
          <button class="btn" onClick={() => void openFolder()}>
            打开文件夹
          </button>
        </div>
      }
    >
      <div class="art-list">
        <Show when={(articles() ?? []).length > 0} fallback={<p class="art-hint">正在读取文章…</p>}>
          <Group label="草稿" items={drafts()} />
          <Group label="已发布" items={published()} />
        </Show>
      </div>
    </Show>
  );
}
