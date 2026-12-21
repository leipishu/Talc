import { createEffect, createMemo, createSignal, on } from "solid-js";
import { coverFocus, type CoverStatusFilter, type CoverView } from "../../../app/covers";
import { readInto } from "../../../app/document";
import { fsRev, showToast } from "../../../app/store";
import { isDesktop, type ArticleCover, type CoverIndex, type GroupInfo } from "../../../ipc";
import { CoverBody } from "./CoverBody";
import { CoverToolbar } from "./CoverToolbar";
import { coverError, coverIndex, coverIndexRoot, coverLoading, loadCovers } from "./coverStore";
import { refuseText, removeOne, setIncludePages, togglePin } from "./coverActions";
import { resolveFocus } from "./coverRules";
import { NO_PRESS } from "./noPress";
import type { ManageTarget } from "./CoverManageDialog";
import { WorkbenchDialogsHost, type AssignTarget } from "./WorkbenchDialogs";

function joinPath(root: string, relative: string): string {
  const separator = root.endsWith("/") || root.endsWith("\\") ? "" : "/";
  return `${root}${separator}${relative}`;
}

function pinArticle(
  root: string,
  index: CoverIndex | null,
  path: string,
  folder: string | null,
): void {
  const article = index?.articles.find((item) => item.path === path);
  if (article) void togglePin(root, article, folder);
}

function customGroupsOf(index: CoverIndex | null): GroupInfo[] {
  return (index?.groups ?? []).filter((group) => group.framework === "custom");
}

function pagesShownOf(groups: GroupInfo[]): boolean {
  return groups.length > 0 && groups.every((group) => group.include_pages);
}

function togglePages(root: string, groups: GroupInfo[]): void {
  if (groups.length === 0) return;
  void setIncludePages(
    root,
    groups.map((group) => group.id),
    !pagesShownOf(groups),
  );
}

function openArticleAt(root: string, path: string): void {
  void readInto(joinPath(root, path));
}

function refreshCovers(root: string): void {
  if (isDesktop && root) void loadCovers(root, true);
}

function removeArticleCover(root: string, index: CoverIndex | null, path: string): void {
  const article = index?.articles.find((item) => item.path === path);
  const field = article?.explicit?.field;
  if (!article || !field || field.includes(".")) return;
  void removeOne(root, article, field).then((result) => {
    if (!result.applied) showToast(refuseText(result.reason));
  });
}

interface FocusSetters {
  setView: (view: CoverView) => void;
  setGroup: (group: string) => void;
  setStatus: (status: CoverStatusFilter) => void;
  setQuery: (query: string) => void;
  setFolder: (folder: string) => void;
  setArticle: (path: string | null) => void;
  setCover: (key: string | null) => void;
}

/** 把外部定位参数落到工作台的筛选与选中状态上。 */
function applyFocus(focus: ReturnType<typeof coverFocus>, setters: FocusSetters): void {
  const next = resolveFocus(focus);
  if (next.view) setters.setView(next.view);
  setters.setGroup(next.group);
  setters.setStatus(next.status);
  setters.setQuery(next.query);
  setters.setFolder(next.folder);
  if (next.article) setters.setArticle(next.article);
  if (next.cover) setters.setCover(next.cover);
}

function filterArticles(
  list: ArticleCover[],
  group: string,
  status: CoverStatusFilter,
  query: string,
): ArticleCover[] {
  const text = query.trim().toLowerCase();
  return list.filter((item) => {
    if (group !== "all" && item.group !== group) return false;
    if (status !== "all" && item.status !== status) return false;
    if (!text) return true;
    return [item.title, item.path, ...item.tags].join("\n").toLowerCase().includes(text);
  });
}

function useCoverDialogs() {
  const [pickerPath, setPickerPath] = createSignal<string | null>(null);
  const [assignTarget, setAssignTarget] = createSignal<AssignTarget | null>(null);
  const [uploadOpen, setUploadOpen] = createSignal(false);
  const [manage, setManage] = createSignal<ManageTarget | null>(null);
  return {
    pickerPath,
    setPickerPath,
    assignTarget,
    setAssignTarget,
    uploadOpen,
    setUploadOpen,
    manage,
    setManage,
  };
}

function useCoverState(root: string) {
  const [view, setView] = createSignal<CoverView>("articles");
  const [group, setGroup] = createSignal("all");
  const [status, setStatus] = createSignal<CoverStatusFilter>("all");
  const [query, setQuery] = createSignal("");
  const [folder, setFolder] = createSignal("all");
  const [article, setArticle] = createSignal<string | null>(null);
  const [cover, setCover] = createSignal<string | null>(null);
  const dialogs = useCoverDialogs();

  createEffect(() => {
    if (isDesktop && root) void loadCovers(root);
  });
  createEffect(
    on(
      fsRev,
      () => {
        if (isDesktop && root && coverIndexRoot() === root) void loadCovers(root, true);
      },
      { defer: true },
    ),
  );
  createEffect(
    on(coverFocus, (focus) => {
      applyFocus(focus, {
        setView,
        setGroup,
        setStatus,
        setQuery,
        setFolder,
        setArticle,
        setCover,
      });
    }),
  );

  return {
    view,
    setView,
    group,
    setGroup,
    status,
    setStatus,
    query,
    setQuery,
    folder,
    setFolder,
    article,
    setArticle,
    cover,
    setCover,
    ...dialogs,
  };
}

/** 封面工作台：博客模式的全页虚拟标签，按文章 / 按封面两个视图，带选封面与分配弹层。 */
export function CoverWorkbench(props: { root: string }) {
  const state = useCoverState(props.root);
  const index = () => (coverIndexRoot() === props.root ? coverIndex() : null);
  const articles = createMemo(() =>
    filterArticles(index()?.articles ?? [], state.group(), state.status(), state.query()),
  );
  const customGroups = () => customGroupsOf(index());
  return (
    <>
      <CoverToolbar
        view={state.view()}
        group={state.group()}
        status={state.status()}
        query={state.query()}
        groups={index()?.groups ?? []}
        loading={coverLoading()}
        onView={state.setView}
        onGroup={state.setGroup}
        onStatus={state.setStatus}
        onQuery={state.setQuery}
        onRefresh={() => refreshCovers(props.root)}
        onUpload={() => state.setUploadOpen(true)}
        pagesAvailable={customGroups().length > 0}
        pagesShown={pagesShownOf(customGroups())}
        onTogglePages={() => togglePages(props.root, customGroups())}
      />
      <div class="art-list" style={NO_PRESS}>
        <CoverBody
          data={index()}
          view={state.view()}
          articles={articles()}
          article={state.article()}
          cover={state.cover()}
          folder={state.folder()}
          root={props.root}
          error={coverError()}
          onArticle={state.setArticle}
          onCover={state.setCover}
          onFolder={state.setFolder}
          onPick={state.setPickerPath}
          onRemove={(path) => removeArticleCover(props.root, index(), path)}
          onPin={(path, folder) => pinArticle(props.root, index(), path, folder)}
          onAssign={(value, label) => state.setAssignTarget({ value, label })}
          onRename={(path) => state.setManage({ kind: "rename", path })}
          onResize={(path) => state.setManage({ kind: "resize", path })}
          onDelete={(path) => state.setManage({ kind: "delete", path })}
          onOpen={(path) => openArticleAt(props.root, path)}
        />
      </div>
      <WorkbenchDialogsHost
        root={props.root}
        index={index()}
        state={state}
        onUploaded={() => refreshCovers(props.root)}
      />
    </>
  );
}
