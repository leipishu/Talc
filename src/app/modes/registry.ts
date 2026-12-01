import { t } from "../../i18n";
import type { ModeDef, ModeId } from "./types";
import { openFile, openFolder } from "../document";
import { ArticleLibrary } from "../../ui/blog/ArticleLibrary";
import { BlogFooter } from "../../ui/blog/BlogFooter";
import { BlogWorkspace } from "../../ui/blog/BlogWorkspace";
import { SitePanel } from "../../ui/blog/SitePanel";
import { CheckPanel } from "../../ui/CheckPanel";
import { DailyPanel } from "../../ui/notes/DailyPanel";
import { NotesFooter } from "../../ui/notes/NotesFooter";
import { NotesWorkspace } from "../../ui/notes/NotesWorkspace";
import { FileTree } from "../../ui/FileTree";
import { GitPanel } from "../../ui/GitPanel";
import { Outline } from "../../ui/Outline";
import { SearchPanel } from "../../ui/SearchPanel";
import { SimpleWorkspace } from "../../ui/simple/SimpleWorkspace";
import { IconGlobe, IconNote, IconPen } from "../../ui/icons";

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
