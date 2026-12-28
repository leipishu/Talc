/** 按需加载的界面块。加载函数与稳定键写在一处：
 *  `Async` 与预取共用同一个键，才能保证"预取过的不会再下载一次"。 */

export const chunk = {
  launcher: () => import("../ui/Launcher").then((module) => module.Launcher),
  notesApp: () => import("../notes/NotesApp").then((module) => module.NotesApp),
  notesLeaf: () => import("../notes/layout/LeafBody").then((module) => module.LeafBody),
  blogWorkspace: () => import("../ui/blog/BlogWorkspace").then((module) => module.BlogWorkspace),
  simpleWorkspace: () =>
    import("../ui/simple/SimpleWorkspace").then((module) => module.SimpleWorkspace),
  editor: () => import("../editor/Editor").then((module) => module.Editor),
  articleLibrary: () => import("../ui/blog/ArticleLibrary").then((module) => module.ArticleLibrary),
  articleSearch: () => import("../ui/blog/ArticleSearch").then((module) => module.ArticleSearch),
  outline: () => import("../ui/Outline").then((module) => module.Outline),
  backlinks: () => import("../ui/blog/BacklinksPanel").then((module) => module.BacklinksPanel),
  gitPanel: () => import("../ui/GitPanel").then((module) => module.GitPanel),
  gitGraph: () => import("../ui/git/GraphPage").then((module) => module.GraphPage),
  gitDiff: () => import("../ui/git/GitDiffPage").then((module) => module.GitDiffPage),
  sitePanel: () => import("../ui/blog/SitePanel").then((module) => module.SitePanel),
  siteConsole: () => import("../ui/blog/SiteConsole").then((module) => module.SiteConsole),
  coversWorkbench: () =>
    import("../ui/blog/covers/CoverWorkbench").then((module) => module.CoverWorkbench),
  coverPanel: () => import("../ui/blog/covers/CoverPanel").then((module) => module.CoverPanel),
  siteCode: () => import("../ui/blog/ConfigCode").then((module) => module.ConfigCode),
  devPreview: () => import("../ui/blog/DevPreview").then((module) => module.DevPreview),
  checkPanel: () => import("../ui/CheckPanel").then((module) => module.CheckPanel),
  settings: () => import("../ui/settings/SettingsDialog").then((module) => module.SettingsDialog),
  exportDialog: () => import("../ui/export/ExportDialog").then((module) => module.ExportDialog),
  create: () => import("../ui/create/CreateDialog").then((module) => module.CreateDialog),
  extEditor: () => import("../ui/ext/ExtEditorHost").then((module) => module.ExtEditorHost),
  image: () => import("../ui/editor/ImageDialog").then((module) => module.ImageDialog),
  immersiveChrome: () =>
    import("../ui/shell/ImmersiveChrome").then((module) => module.ImmersiveChrome),
  shellRuntime: () => import("./shellRuntime").then((module) => module.ShellRuntime),
  closeConfirm: () =>
    import("../ui/shell/CloseConfirmDialog").then((module) => module.CloseConfirmDialog),
  wordmark: () => import("../ui/wordmark").then((module) => module.TalcWordmark),
  notesGraph: () => import("../notes/graph/GraphView").then((module) => module.GraphView),
  notesAside: () => import("../notes/aside/Aside").then((module) => module.Aside),
  notesTrash: () => import("../notes/explorer/TrashPanel").then((module) => module.TrashPanel),
  notesSearch: () => import("../notes/search/SearchView").then((module) => module.SearchView),
  notesTags: () => import("../notes/tags/TagsPane").then((module) => module.TagsPane),
  notesBookmarks: () =>
    import("../notes/bookmarks/BookmarksPane").then((module) => module.BookmarksPane),
  notesPalette: () => import("../notes/palette/Palette").then((module) => module.Palette),
  notesHelp: () => import("../notes/help/HelpPanel").then((module) => module.HelpPanel),
  notesOnboarding: () =>
    import("../notes/onboarding/Onboarding").then((module) => module.Onboarding),
  notesWelcome: () => import("../notes/shell/Welcome").then((module) => module.Welcome),
  notesTour: () => import("../notes/onboarding/Tour").then((module) => module.Tour),
  notesSnapshots: () =>
    import("../notes/snapshots/SnapshotsDialog").then((module) => module.SnapshotsDialog),
  notesNewNote: () =>
    import("../notes/templates/NewNoteDialog").then((module) => module.NewNoteDialog),
  notesDailySetup: () =>
    import("../notes/daily/DailySetupDialog").then((module) => module.DailySetupDialog),
};
