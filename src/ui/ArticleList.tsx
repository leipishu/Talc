import { For, Show, createResource, createSignal } from "solid-js";
import { openFolder } from "../app/document";
import { loadDocument, showToast, vaultRoot } from "../app/store";
import { nowStamp } from "../doc/frontmatter";
import { gitStatus, isDesktop, listArticles, newArticle, readDocument, type Article } from "../ipc";
import { IconPlus } from "./icons";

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

function NewArticleRow(props: { onCreate: (title: string) => void }) {
  const [title, setTitle] = createSignal("");
  const submit = () => {
    props.onCreate(title());
    setTitle("");
  };
  return (
    <div class="art-new">
      <input
        class="art-new__input"
        placeholder="新建文章，回车创建"
        value={title()}
        onInput={(event) => setTitle(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            submit();
          }
        }}
      />
      <button class="icon-btn" title="创建" onClick={submit}>
        <IconPlus size={13} />
      </button>
    </div>
  );
}

function Group(props: { label: string; items: Article[]; changed: Set<string> }) {
  return (
    <Show when={props.items.length > 0}>
      <div class="art-group">
        {props.label} {props.items.length}
      </div>
      <For each={props.items}>
        {(article) => (
          <button class="art-item" onClick={() => void openArticle(article)} title={article.path}>
            <span class="art-title">{article.title || "无标题"}</span>
            <Show when={props.changed.has(article.path)}>
              <span class="art-dot" title="有未提交修改" />
            </Show>
            <span class="art-meta">{article.date.slice(0, 10)}</span>
          </button>
        )}
      </For>
    </Show>
  );
}

export function ArticleList() {
  const [articles, { refetch }] = createResource(vaultRoot, async (root) => {
    if (!isDesktop || !root) return [];
    try {
      return await listArticles(root);
    } catch {
      return [];
    }
  });

  const [status, { refetch: refetchStatus }] = createResource(vaultRoot, async (root) => {
    if (!isDesktop || !root) return null;
    try {
      return await gitStatus(root);
    } catch {
      return null;
    }
  });

  const changed = () => new Set((status()?.changes ?? []).map((change) => change.path));
  const drafts = () => (articles() ?? []).filter((article) => article.draft);
  const published = () => (articles() ?? []).filter((article) => !article.draft);

  const create = async (title: string) => {
    const root = vaultRoot();
    if (!root) return;
    try {
      const path = await newArticle(root, title, nowStamp());
      await refetch();
      await refetchStatus();
      loadDocument(path, await readDocument(path));
      showToast("已创建");
    } catch (error) {
      showToast(`创建失败：${(error as { code?: string }).code ?? "unknown"}`);
    }
  };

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
      <NewArticleRow onCreate={(title) => void create(title)} />
      <div class="art-list">
        <Show
          when={(articles() ?? []).length > 0}
          fallback={<p class="art-hint">这个仓库里还没有文章。</p>}
        >
          <Group label="草稿" items={drafts()} changed={changed()} />
          <Group label="已发布" items={published()} changed={changed()} />
        </Show>
      </div>
    </Show>
  );
}
