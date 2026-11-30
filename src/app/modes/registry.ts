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
    label: "博客",
    blurb: "写文章、发布",
    icon: IconGlobe,
    views: ["wysiwyg", "hybrid", "source"],
    tools: [
      { id: "articles", label: "文章", icon: IconNote, Panel: ArticleLibrary },
      { id: "outline", label: "大纲", icon: IconList, Panel: Outline },
      { id: "changes", label: "变更", icon: IconGit, Panel: GitPanel },
      { id: "site", label: "站点", icon: IconGlobe, Panel: SitePanel },
      { id: "preflight", label: "检查", icon: IconCheck, Panel: CheckPanel },
    ],
    Workspace: BlogWorkspace,
    Status: BlogStatus,
    open: { label: "打开博客仓库", run: openFolder },
  },
  notes: {
    id: "notes",
    label: "笔记",
    blurb: "长期积累、双向链接",
    icon: IconNote,
    views: ["wysiwyg", "hybrid", "source"],
    tools: [
      { id: "files", label: "文件", icon: IconFolder, Panel: FileTree },
      { id: "search", label: "搜索", icon: IconSearch, Panel: SearchPanel },
      { id: "daily", label: "日记", icon: IconCalendar, Panel: DailyPanel },
    ],
    Workspace: NotesWorkspace,
    Status: NotesStatus,
    open: { label: "打开 vault", run: openFolder },
  },
  simple: {
    id: "simple",
    label: "简单",
    blurb: "开一个文件，写完就走",
    icon: IconPen,
    views: ["wysiwyg", "hybrid", "source"],
    tools: [],
    Workspace: SimpleWorkspace,
    Status: SimpleStatus,
    open: { label: "打开文件", run: openFile },
  },
};
