import { t } from "../../i18n";
import type { ModeDef, ModeId } from "./types";
import { openFile, openFolder } from "../document";
import { ArticleLibrary } from "../../ui/blog/ArticleLibrary";
import { BlogStatus } from "../../ui/blog/BlogStatus";
import { BlogWorkspace } from "../../ui/blog/BlogWorkspace";
import { SitePanel } from "../../ui/blog/SitePanel";
import { CheckPanel } from "../../ui/CheckPanel";
import { DailyPanel } from "../../ui/notes/DailyPanel";
import { NotesStatus } from "../../ui/notes/NotesStatus";
import { NotesWorkspace } from "../../ui/notes/NotesWorkspace";
import { FileTree } from "../../ui/FileTree";
import { GitPanel } from "../../ui/GitPanel";
import { Outline } from "../../ui/Outline";
import { SearchPanel } from "../../ui/SearchPanel";
import { SimpleStatus } from "../../ui/simple/SimpleStatus";
import { SimpleWorkspace } from "../../ui/simple/SimpleWorkspace";
import {
  IconCalendar,
  IconCheck,
  IconFolder,
  IconGit,
  IconGlobe,
  IconList,
  IconNote,
  IconPen,
  IconSearch,
} from "../../ui/icons";

/** 三个模式各自的全部界面。工具条只列本模式的东西，
 *  所以"简单模式里冒出搜索按钮"这种事在结构上不可能发生。 */
export const MODES: Record<ModeId, ModeDef> = {
  blog: {
    id: "blog",
    label: t("mode.blog"),
    blurb: t("mode.blogBlurb"),
    icon: IconGlobe,
    views: ["wysiwyg", "hybrid", "source"],
    tools: [
      { id: "articles", label: t("tool.articles"), icon: IconNote, Panel: ArticleLibrary },
      { id: "outline", label: t("tool.outline"), icon: IconList, Panel: Outline },
      { id: "changes", label: t("tool.changes"), icon: IconGit, Panel: GitPanel },
      { id: "site", label: t("tool.site"), icon: IconGlobe, Panel: SitePanel },
      { id: "preflight", label: t("tool.preflight"), icon: IconCheck, Panel: CheckPanel },
    ],
    Workspace: BlogWorkspace,
    Status: BlogStatus,
    open: { label: t("cmd.openFolder"), run: openFolder },
  },
  notes: {
    id: "notes",
    label: t("mode.notes"),
    blurb: t("mode.notesBlurb"),
    icon: IconNote,
    views: ["wysiwyg", "hybrid", "source"],
    tools: [
      { id: "files", label: t("tool.files"), icon: IconFolder, Panel: FileTree },
      { id: "search", label: t("tool.search"), icon: IconSearch, Panel: SearchPanel },
      { id: "daily", label: t("tool.daily"), icon: IconCalendar, Panel: DailyPanel },
    ],
    Workspace: NotesWorkspace,
    Status: NotesStatus,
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
    Status: SimpleStatus,
    open: { label: t("cmd.openFile"), run: openFile },
  },
};
