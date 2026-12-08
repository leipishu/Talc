import { For, Show, createSignal } from "solid-js";
import { openFolder, readInto } from "../../app/document";
import { renaming, setRenaming } from "../../app/fileOps";
import { useMode } from "../../app/modes/context";
import { focusPane, paneTab, sessions } from "../../app/modes/store";
import { t } from "../../i18n";
import type { ModeContextValue } from "../../app/modes/context";
import { showToast } from "../../app/store";
import { nowStamp } from "../../doc/frontmatter";
import { newArticle, type Article } from "../../ipc";
import { blogConfig } from "../../app/blogConfig";
import { IconPlus } from "../icons";
import { RenameInput } from "../RenameInput";
import { useLibrary } from "./useLibrary";
import { Button } from "../kit/core/Button";
import { IconButton } from "../kit/core/IconButton";
import { clickSuppressed, startArticleDrag } from "../shell/tabDrag";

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
      const config = blogConfig();
      const path = await newArticle(
        root,
        title,
        nowStamp(),
        config.articleDir || undefined,
        config.draft,
      );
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
        placeholder={t("article.newPlaceholder")}
        value={title()}
        onInput={(event) => setTitle(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            submit();
          }
        }}
      />
      <IconButton label={t("article.create")} onClick={submit}>
        <IconPlus size={13} />
      </IconButton>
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
      <Show when={props.label}>
        <div class="art-group">
          {props.label} {props.items.length}
        </div>
      </Show>
      <For each={props.items}>
        {(article) => (
          <ArticleRow
            article={article}
            changed={props.changed.has(article.path)}
            active={!!props.current?.endsWith(article.path)}
            onOpen={() => props.onOpen(article)}
          />
        )}
      </For>
    </Show>
  );
}

/** 一行文章：双击改名，右键出菜单，拖到编辑区边缘开分屏。
 *  改名走和文件树同一套逻辑。 */
function ArticleRow(props: {
  article: Article;
  changed: boolean;
  active: boolean;
  onOpen: () => void;
}) {
  const editing = () => renaming() === props.article.path;
  const stem = () =>
    props.article.path
      .split("/")
      .pop()
      ?.replace(/\.mdx?$/i, "") ?? "";

  return (
    <Show
      when={editing()}
      fallback={
        <button
          class="art-item"
          classList={{ "is-on": props.active }}
          onClick={() => {
            // 拖完紧接着的那次 click 要吞掉，否则松手会顺手打开这一篇
            if (!clickSuppressed()) props.onOpen();
          }}
          onPointerDown={(event) =>
            startArticleDrag(event, props.article.path, props.article.title || stem())
          }
          onDblClick={(event) => {
            event.preventDefault();
            setRenaming(props.article.path);
          }}
          title={props.article.path}
          data-menu="file"
          data-path={props.article.path}
        >
          <span class="art-title">{props.article.title || t("article.untitled")}</span>
          <Show when={props.changed}>
            <span class="art-dot" title={t("article.changed")} />
          </Show>
          <span class="art-meta">{props.article.date.slice(0, 10)}</span>
        </button>
      }
    >
      <RenameInput path={props.article.path} initial={stem()} class="art-rename" />
    </Show>
  );
}

function LibraryList(props: {
  lib: ReturnType<typeof useLibrary>;
  current: string | null;
  onOpen: (article: Article) => void;
}) {
  const [showMeta, setShowMeta] = createSignal(false);
  const changed = () => props.lib.changed();

  return (
    <div class="art-list">
      <Show
        when={(props.lib.articles() ?? []).length > 0}
        fallback={<p class="art-hint">{t("article.empty")}</p>}
      >
        <Group
          label={t("article.drafts")}
          items={props.lib.drafts()}
          changed={changed()}
          current={props.current}
          onOpen={props.onOpen}
        />
        <Group
          label={t("article.published")}
          items={props.lib.published()}
          changed={changed()}
          current={props.current}
          onOpen={props.onOpen}
        />
        <Group
          label={t("article.pages")}
          items={props.lib.pages()}
          changed={changed()}
          current={props.current}
          onOpen={props.onOpen}
        />
        <Show when={props.lib.meta().length > 0}>
          <button class="art-group art-group--toggle" onClick={() => setShowMeta(!showMeta())}>
            <span>{showMeta() ? "▾" : "▸"}</span>
            {t("article.repoFiles")} {props.lib.meta().length}
          </button>
          <Show when={showMeta()}>
            <Group
              label=""
              items={props.lib.meta()}
              changed={changed()}
              current={props.current}
              onOpen={props.onOpen}
            />
          </Show>
        </Show>
      </Show>
    </div>
  );
}

export function ArticleLibrary() {
  const ctx = useMode();
  const lib = useLibrary(() => ctx.session.root);
  const { open, create } = makeActions(ctx, lib);
  // 打开态跟着焦点栏：分屏时在哪一栏写作，列表里就强调哪一篇
  const current = () => {
    const tab = sessions[ctx.id].tabs.find(
      (item) => item.id === paneTab(ctx.id, focusPane(ctx.id)),
    );
    return tab?.path ?? ctx.session.docPath;
  };

  return (
    <Show
      when={ctx.session.root}
      fallback={
        <div class="panel-empty">
          <p>{t("article.noRepo")}</p>
          <Button size="sm" onClick={() => void openFolder()}>
            {t("article.openFolder")}
          </Button>
        </div>
      }
    >
      <NewArticleRow onCreate={(title) => void create(title)} />
      <LibraryList lib={lib} current={current()} onOpen={open} />
    </Show>
  );
}
