import { useMode } from "../../app/modes/context";
import { gitInfoOf, gitRefsOf, gitStatusOf, refreshGitAll } from "../../app/gitState";
import { createBranchActions } from "./actions/branches";
import { createChangeActions } from "./actions/changes";
import { createCommitActions } from "./actions/commit";
import { createRemoteActions } from "./actions/remote";
import { createSheetActions } from "./actions/sheets";
import { createStashActions } from "./actions/stash";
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
    ...createRemoteActions(root),
    ...createStashActions(root),
  };
}

export type Git = ReturnType<typeof useGit>;
