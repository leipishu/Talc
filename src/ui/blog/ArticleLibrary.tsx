import { Show, createSignal } from "solid-js";
import { openFolder, readInto } from "../../app/document";
import { openCovers } from "../../app/covers";
import { useMode } from "../../app/modes/context";
import { activateTab, focusPane, paneTab, samePath, sessions } from "../../app/modes/store";
import { t } from "../../i18n";
import type { ModeContextValue } from "../../app/modes/context";
import { bumpFs, showToast } from "../../app/store";
import { nowStamp } from "../../doc/frontmatter";
import { newArticle, type Article } from "../../ipc";
import { blogConfig, updateBlogConfig } from "../../app/blogConfig";
import { IconPlus } from "../icons";
import { LibraryList } from "./LibraryList";
import { SectionList } from "./SectionList";
import { useLibrary } from "./useLibrary";
import { Button } from "../kit/core/Button";
import { IconButton } from "../kit/core/IconButton";
import { isImeKey } from "../../app/ime";

function join(root: string, relative: string): string {
  const separator = root.endsWith("/") || root.endsWith("\\") ? "" : "/";
  return `${root}${separator}${relative}`;
}

function makeActions(ctx: ModeContextValue, lib: ReturnType<typeof useLibrary>) {
  const open = (article: Article) => {
    const root = ctx.session.root;
    if (root) void readInto(join(root, article.path));
  };

  /** 语言组头：把这一篇的全部语言版本依次打开，最后把默认语言版本切到前面。 */
  const openAll = (articles: Article[]) => {
    const root = ctx.session.root;
    if (!root || articles.length === 0) return;
    void (async () => {
      for (const article of articles) await readInto(join(root, article.path));
      const primary = join(root, articles[0].path);
      const tab = sessions[ctx.id].tabs.find((item) => samePath(item.path, primary));
      if (tab) activateTab(ctx.id, tab.id);
    })();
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
      // 通知磁盘版本变化：文章库与封面索引都跟着 fsRev 刷新，新文章才会出现在封面工作台里
      bumpFs();
      await lib.refetchStatus();
      await readInto(path);
      showToast("已创建");
    } catch (error) {
      showToast(`创建失败：${(error as { code?: string }).code ?? "unknown"}`);
    }
  };

  return { open, openAll, create };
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
          if (isImeKey(event)) return;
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

function LibraryTools(props: { view: string; onToggle: () => void; onCovers: () => void }) {
  return (
    <div class="art-new">
      <Button
        size="sm"
        appearance="ghost"
        on={props.view === "dir"}
        title={t("article.viewHint")}
        onClick={props.onToggle}
      >
        {props.view === "dir" ? t("article.byDir") : t("article.byStatus")}
      </Button>
      <Button
        size="sm"
        appearance="ghost"
        title={t("covers.openCurrentHint")}
        onClick={props.onCovers}
      >
        {t("covers.openCover")}
      </Button>
    </div>
  );
}

/** 文章库：新建一行 + 虚拟滚动的文章列表。
 *  列表本身在 `LibraryList` 里，这里只负责数据源与"新建"动作。 */
export function ArticleLibrary() {
  const ctx = useMode();
  const lib = useLibrary(() => ctx.session.root);
  const { open, openAll, create } = makeActions(ctx, lib);
  // 视图是仓库级偏好：同一个人的两个站点，习惯通常一致
  const view = () => blogConfig().view;
  const toggleView = () => updateBlogConfig({ view: view() === "dir" ? "status" : "dir" });
  const openSource = (relative: string) => {
    const root = ctx.session.root;
    if (root) void readInto(join(root, relative));
  };
  const relativeCurrent = () => {
    const root = ctx.session.root;
    const path = current();
    if (!root || !path) return null;
    const base = root.replace(/\\/g, "/").replace(/\/+$/, "");
    const target = path.replace(/\\/g, "/");
    return target.startsWith(`${base}/`) ? target.slice(base.length + 1) : null;
  };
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
        <div class="empty-state empty-state--panel">
          <p>{t("article.noRepo")}</p>
          <Button size="sm" onClick={() => void openFolder()}>
            {t("article.openFolder")}
          </Button>
        </div>
      }
    >
      <NewArticleRow onCreate={(title) => void create(title)} />
      <LibraryTools
        view={view()}
        onToggle={toggleView}
        onCovers={() => {
          const root = ctx.session.root;
          if (root) openCovers(root, { article: relativeCurrent() ?? undefined });
        }}
      />
      <Show
        when={view() === "dir"}
        fallback={
          <LibraryList lib={lib} current={relativeCurrent()} onOpen={open} onOpenAll={openAll} />
        }
      >
        <SectionList lib={lib} current={relativeCurrent()} onOpen={open} onSource={openSource} />
      </Show>
    </Show>
  );
}
