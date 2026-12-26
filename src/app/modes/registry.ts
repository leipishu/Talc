import { createComponent } from "solid-js";
import { t } from "../../i18n";
import type { ModeDef, ModeId } from "./types";
import {
  IconChecklist,
  IconGit,
  IconGlobe,
  IconImage,
  IconLinks,
  IconList,
  IconNote,
  IconPen,
  IconSearch,
} from "../../ui/icons";
import { BlogFooter } from "../../ui/blog/BlogFooter";
import { WorkspaceFallback } from "../../ui/shell/WorkspaceFallback";
import { Async, loadOnce } from "../async";
import { chunk } from "../chunks";

/** 工作区与面板全部按需加载。
 *
 *  启动时唯一必须到位的只有「外壳 + 启动台」：它们只依赖元数据（标题、图标、
 *  工具列表），所以这里把界面组件换成异步块，编辑器（CodeMirror 约 400KB）
 *  和各面板各自成块，等真的打开某个模式 / 某个面板时才取。
 *
 *  取回来之后模块就在浏览器缓存里，切模式不再有等待；preload.ts 还会在首帧
 *  之后的空闲时间提前把它们拉下来，把「第一次点击」的延迟也抹掉。
 *
 *  注意这里用的是 `Async` 而不是 `lazy` + `Suspense`：Suspense 会被子树里
 *  任何一次资源取数触发，外壳挂上去之后切标签、点双链都会让整个窗口闪一帧。 */

const workspaceFallback = () => createComponent(WorkspaceFallback, {});

const BlogWorkspace = Async("chunk:blog", chunk.blogWorkspace, workspaceFallback);
const SimpleWorkspace = Async("chunk:simple", chunk.simpleWorkspace, workspaceFallback);

const ArticleLibrary = Async("chunk:articles", chunk.articleLibrary);
const ArticleSearch = Async("chunk:search", chunk.articleSearch);
const CoverPanel = Async("chunk:cover-panel", chunk.coverPanel);
const Outline = Async("chunk:outline", chunk.outline);
const BacklinksPanel = Async("chunk:backlinks", chunk.backlinks);
const GitPanel = Async("chunk:git", chunk.gitPanel);
const SitePanel = Async("chunk:site", chunk.sitePanel);
const CheckPanel = Async("chunk:preflight", chunk.checkPanel);

/** 三个模式各自的全部界面。侧栏只列本模式的工具，
 *  所以"简单模式里冒出搜索标签"这种事在结构上不可能发生。
 *
 *  文案一律写成 getter，不要在这里直接调 `t()` 求值：这份表是模块级常量，
 *  只在首次 import 时求值一次，那样切语言之后模式名与说明会停在旧语言上。
 *  getter 把 `t()` 推迟到读取的那一刻，读取点在 JSX 里，于是 `locale()` 被订阅，
 *  切语言时启动台、模式下拉、侧栏会跟着一起换。 */
export const MODES: Record<ModeId, ModeDef> = {
  blog: {
    id: "blog",
    get label() {
      return t("mode.blog");
    },
    get blurb() {
      return t("mode.blogBlurb");
    },
    icon: IconGlobe,
    views: ["wysiwyg", "hybrid", "source"],
    tools: [
      {
        id: "articles",
        get label() {
          return t("tool.articles");
        },
        icon: IconNote,
        Panel: ArticleLibrary,
      },
      {
        id: "covers",
        get label() {
          return t("tool.covers");
        },
        icon: IconImage,
        Panel: CoverPanel,
      },
      {
        id: "search",
        get label() {
          return t("tool.search");
        },
        icon: IconSearch,
        Panel: ArticleSearch,
      },
      {
        id: "outline",
        get label() {
          return t("tool.outline");
        },
        icon: IconList,
        Panel: Outline,
      },
      {
        id: "backlinks",
        get label() {
          return t("tool.backlinks");
        },
        icon: IconLinks,
        Panel: BacklinksPanel,
      },
      {
        id: "changes",
        get label() {
          return t("tool.changes");
        },
        icon: IconGit,
        Panel: GitPanel,
      },
      {
        id: "site",
        get label() {
          return t("tool.site");
        },
        icon: IconGlobe,
        Panel: SitePanel,
      },
      {
        id: "preflight",
        get label() {
          return t("tool.preflight");
        },
        icon: IconChecklist,
        Panel: CheckPanel,
      },
    ],
    Workspace: BlogWorkspace,
    Footer: BlogFooter,
  },
  notes: {
    id: "notes",
    get label() {
      return t("mode.notes");
    },
    get blurb() {
      return t("mode.notesBlurb");
    },
    icon: IconNote,
    // 自带外壳：顶栏、活动条、状态栏都在 NotesApp 里，不再套共享 TitleBar
    standalone: true,
    views: ["wysiwyg", "source"],
    tools: [],
    Workspace: () => null,
    Footer: () => null,
  },
  simple: {
    id: "simple",
    get label() {
      return t("mode.simple");
    },
    get blurb() {
      return t("mode.simpleBlurb");
    },
    icon: IconPen,
    views: ["wysiwyg", "hybrid", "source"],
    tools: [],
    Workspace: SimpleWorkspace,
    // 简单模式没有侧栏，脚注贴在纸的右下角（见 SimpleFoot）
    Footer: () => null,
  },
};

/** 首帧之后空闲时预取：把「第一次切模式 / 第一次开编辑器」的下载等待也省掉。
 *  顺序有讲究——先工作区，再编辑器，最后面板。键与 `Async` 一致，命中缓存
 *  的块不会再请求第二次。 */
export const PRELOAD: (() => Promise<unknown>)[] = [
  () => loadOnce("chunk:notes-app", chunk.notesApp),
  () => loadOnce("chunk:blog", chunk.blogWorkspace),
  () => loadOnce("chunk:simple", chunk.simpleWorkspace),
  () => loadOnce("chunk:editor", chunk.editor),
  () => loadOnce("chunk:notes-leaf", chunk.notesLeaf),
  () => loadOnce("chunk:articles", chunk.articleLibrary),
  () => loadOnce("chunk:console", chunk.siteConsole),
  () => loadOnce("chunk:search", chunk.articleSearch),
  () => loadOnce("chunk:outline", chunk.outline),
  () => loadOnce("chunk:git", chunk.gitPanel),
];
