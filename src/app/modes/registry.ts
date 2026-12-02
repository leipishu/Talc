import { lazy, type Component } from "solid-js";
import { t } from "../../i18n";
import type { ModeDef, ModeId } from "./types";
import { IconGlobe, IconNote, IconPen } from "../../ui/icons";
import { BlogFooter } from "../../ui/blog/BlogFooter";
import { NotesFooter } from "../../ui/notes/NotesFooter";

/** 工作区与面板全部按需加载。
 *
 *  启动时唯一必须到位的只有「外壳 + 启动台」：它们只依赖元数据（标题、图标、
 *  工具列表），所以这里把界面组件换成 lazy 组件，编辑器（CodeMirror 约 400KB）
 *  和各面板各自成块，等真的打开某个模式 / 某个面板时才取。
 *
 *  取回来之后模块就在浏览器缓存里，切模式不再有等待；preload.ts 还会在首帧
 *  之后的空闲时间提前把它们拉下来，把「第一次点击」的延迟也抹掉。 */

function panel(load: () => Promise<Component>): Component {
  return lazy(async () => ({ default: await load() }));
}

const BlogWorkspace = lazy(() =>
  import("../../ui/blog/BlogWorkspace").then((module) => ({ default: module.BlogWorkspace })),
);
const NotesWorkspace = lazy(() =>
  import("../../ui/notes/NotesWorkspace").then((module) => ({ default: module.NotesWorkspace })),
);
const SimpleWorkspace = lazy(() =>
  import("../../ui/simple/SimpleWorkspace").then((module) => ({ default: module.SimpleWorkspace })),
);

const ArticleLibrary = panel(() =>
  import("../../ui/blog/ArticleLibrary").then((module) => module.ArticleLibrary),
);
const Outline = panel(() => import("../../ui/Outline").then((module) => module.Outline));
const GitPanel = panel(() => import("../../ui/GitPanel").then((module) => module.GitPanel));
const SitePanel = panel(() => import("../../ui/blog/SitePanel").then((module) => module.SitePanel));
const CheckPanel = panel(() => import("../../ui/CheckPanel").then((module) => module.CheckPanel));
const FileTree = panel(() => import("../../ui/FileTree").then((module) => module.FileTree));
const SearchPanel = panel(() =>
  import("../../ui/SearchPanel").then((module) => module.SearchPanel),
);
const DailyPanel = panel(() =>
  import("../../ui/notes/DailyPanel").then((module) => module.DailyPanel),
);

/** 打开仓库 / 文件也按需取：dialog 插件只有真的点了「打开」才需要。 */
const openFolder = () => void import("../document").then((module) => module.openFolder());
const openFile = () => void import("../document").then((module) => module.openFile());

/** 三个模式各自的全部界面。侧栏只列本模式的工具，
 *  所以"简单模式里冒出搜索标签"这种事在结构上不可能发生。 */
export const MODES: Record<ModeId, ModeDef> = {
  blog: {
    id: "blog",
    label: t("mode.blog"),
    blurb: t("mode.blogBlurb"),
    icon: IconGlobe,
    views: ["wysiwyg", "hybrid", "source"],
    tools: [
      { id: "articles", label: t("tool.articles"), Panel: ArticleLibrary },
      { id: "outline", label: t("tool.outline"), Panel: Outline },
      { id: "changes", label: t("tool.changes"), Panel: GitPanel },
      { id: "site", label: t("tool.site"), Panel: SitePanel },
      { id: "preflight", label: t("tool.preflight"), Panel: CheckPanel },
    ],
    Workspace: BlogWorkspace,
    Footer: BlogFooter,
    open: { label: t("cmd.openFolder"), run: openFolder },
  },
  notes: {
    id: "notes",
    label: t("mode.notes"),
    blurb: t("mode.notesBlurb"),
    icon: IconNote,
    views: ["wysiwyg", "hybrid", "source"],
    tools: [
      { id: "files", label: t("tool.files"), Panel: FileTree },
      { id: "search", label: t("tool.search"), Panel: SearchPanel },
      { id: "daily", label: t("tool.daily"), Panel: DailyPanel },
    ],
    Workspace: NotesWorkspace,
    Footer: NotesFooter,
    open: { label: t("cmd.openFolder"), run: openFolder },
  },
  simple: {
    id: "simple",
    label: t("mode.simple"),
    blurb: t("mode.simpleBlurb"),
    icon: IconPen,
    views: ["wysiwyg", "hybrid", "source"],
    tools: [],
    Workspace: SimpleWorkspace,
    // 简单模式没有侧栏，脚注贴在纸的右下角（见 SimpleFoot）
    Footer: () => null,
    open: { label: t("cmd.openFile"), run: openFile },
  },
};

/** 首帧之后空闲时预取：把「第一次切模式 / 第一次开编辑器」的下载等待也省掉。
 *  顺序有讲究——先工作区，再编辑器，最后面板。 */
export const PRELOAD: (() => Promise<unknown>)[] = [
  () => import("../../ui/blog/BlogWorkspace"),
  () => import("../../ui/notes/NotesWorkspace"),
  () => import("../../ui/simple/SimpleWorkspace"),
  () => import("../../editor/Editor"),
  () => import("../../ui/blog/ArticleLibrary"),
  () => import("../../ui/FileTree"),
  () => import("../../ui/Outline"),
  () => import("../../ui/GitPanel"),
  () => import("../../ui/SearchPanel"),
];
