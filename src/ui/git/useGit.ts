import { useMode } from "../../app/modes/context";
import { gitInfoOf, gitRefsOf, gitStatusOf, refreshGitAll } from "../../app/gitState";
import { createBranchActions } from "./actions/branches";
import { createChangeActions } from "./actions/changes";
import { createCommitActions } from "./actions/commit";
import { createHistoryActions } from "./actions/history";
import { createRemoteActions, createRemoteManageActions } from "./actions/remote";
import { createRefActions } from "./actions/refs";
import { createTagActions } from "./actions/tags";
import { createHunkActions, createSheetActions } from "./actions/sheets";
import { createStashActions } from "./actions/stash";
import { createSubmoduleActions } from "./actions/submodules";
import {
  branchesOf,
  busy,
  changesOf,
  conflictedOf,
  exhausted,
  identityOpen,
  loadMoreLog,
  log,
  message,
  more,
  outputOpen,
  repoOperation,
  setIdentityOpen,
  setMessage,
  setOutputOpen,
  compare,
  setCompare,
  sheet,
  stagedOf,
  startLogSync,
  unstagedOf,
} from "./state";

export type Tab = "changes" | "history" | "branches";

export { PAGE } from "./state";

/** Git 面板的门面：把仓库状态、历史分页与各动作工厂拼成一个对象。
 *  组件只认它，不直接碰 IPC，也不各自维护状态。 */
export function useGit() {
  const ctx = useMode();
  const root = () => ctx.session.root;
  startLogSync(root);

  return {
    root,
    info: gitInfoOf,
    status: gitStatusOf,
    refs: gitRefsOf,
    sheet,
    busy,
    message,
    setMessage,
    identityOpen,
    setIdentityOpen,
    outputOpen,
    setOutputOpen,
    changes: changesOf,
    staged: stagedOf,
    unstaged: unstagedOf,
    conflicted: conflictedOf,
    merging: () => gitStatusOf()?.merging === true,
    repoOperation,
    branches: branchesOf,
    compare,
    log,
    more,
    exhausted,
    loadMore: () => loadMoreLog(root()),
    refresh: () => void refreshGitAll(),
    loadBranches: () => refreshGitAll(),
    ...createChangeActions(root),
    ...createCommitActions(root),
    ...createBranchActions(root),
    ...createSheetActions(root),
    ...createHunkActions(root),
    ...createRemoteActions(root),
    ...createStashActions(root),
    ...createSubmoduleActions(root),
    ...createRefActions(root),
    ...createTagActions(root),
    ...createRemoteManageActions(root),
    ...createHistoryActions(root),
    openCompare: (base: string, head: string) => setCompare({ base, head }),
    closeCompare: () => setCompare(null),
  };
}

export type Git = ReturnType<typeof useGit>;
