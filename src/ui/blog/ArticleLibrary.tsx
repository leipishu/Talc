import { For, Show, createSignal } from "solid-js";
import { openFolder, readInto } from "../../app/document";
import { useMode } from "../../app/modes/context";
import type { ModeContextValue } from "../../app/modes/context";
import { showToast } from "../../app/store";
import { nowStamp } from "../../doc/frontmatter";
import { newArticle, type Article } from "../../ipc";
import { IconPlus } from "../icons";
import { useLibrary } from "./useLibrary";

function join(root: string, relative: string): string {
  const separator = root.endsWith("/") || root.endsWith("\\") ? "" : "/";
  return `${root}${separator}${relative}`;
}

function makeActions(ctx: ModeContextValue, lib: ReturnType<typeof useLibrary>) {
  const open = (article: Article) => {
    const root = ctx.session.root;
    if (root) void readInto(join(root, article.path));
  };

  const create = async (title: string) => {
    const root = ctx.session.root;
    if (!root) return;
    try {
      const path = await newArticle(root, title, nowStamp());
      await lib.refetch();
      await lib.refetchStatus();
      await readInto(path);
      showToast("已创建");
    } catch (error) {
      showToast(`创建失败：${(error as { code?: string }).code ?? "unknown"}`);
    }
  };

  return { open, create };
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

function Group(props: {
  label: string;
  items: Article[];
  changed: Set<string>;
  current: string | null;
  onOpen: (article: Article) => void;
}) {
  return (
    <Show when={props.items.length > 0}>
      <div class="art-group">
        {props.label} {props.items.length}
      </div>
      <For each={props.items}>
        {(article) => (
          <button
            class="art-item"
            classList={{ "is-on": props.current?.endsWith(article.path) }}
            onClick={() => props.onOpen(article)}
            title={article.path}
          >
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

export function ArticleLibrary() {
  const ctx = useMode();
  const lib = useLibrary(() => ctx.session.root);
  const { open, create } = makeActions(ctx, lib);

  return (
    <Show
      when={ctx.session.root}
      fallback={
        <div class="panel-empty">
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
          when={(lib.articles() ?? []).length > 0}
          fallback={<p class="art-hint">这个仓库里还没有文章。</p>}
        >
          <Group
            label="草稿"
            items={lib.drafts()}
            changed={lib.changed()}
            current={ctx.session.docPath}
            onOpen={open}
          />
          <Group
            label="已发布"
            items={lib.published()}
            changed={lib.changed()}
            current={ctx.session.docPath}
            onOpen={open}
          />
        </Show>
      </div>
    </Show>
  );
}
