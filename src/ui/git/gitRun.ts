import { refreshGit, showToast } from "../../app/store";
import { t } from "../../i18n";
import type { Setter } from "solid-js";
import type { BlameLine, GitChange } from "../../ipc";
import type { SheetState } from "./DiffView";

/** 动作层只认这几个口子，不直接摸信号。 */
export interface GitDeps {
  root: () => string | null;
  busy: () => boolean;
  setBusy: Setter<boolean>;
  sheet: () => SheetState | null;
  setSheet: Setter<SheetState | null>;
  changes: () => GitChange[];
  staged: () => GitChange[];
  message: () => string;
  setMessage: Setter<string>;
  loadBranches: () => Promise<void>;
  setBlame: Setter<BlameLine[] | null>;
  currentFile: () => string | null;
}

/** 每个动作都要"忙碌标记 + 失败提示 + 完成后刷新"，这里统一包一次。 */
export interface Runner {
  run: (action: () => Promise<void>) => void;
  /** 没有仓库就什么都不做，省掉每个动作里那句 root 判空 */
  onRoot: (action: (root: string) => Promise<void>) => void;
}

function errorCode(error: unknown): string {
  return (error as { code?: string }).code ?? "git.failed";
}

export function createRunner(deps: GitDeps): Runner {
  const run = (action: () => Promise<void>): void => {
    if (deps.busy()) return;
    deps.setBusy(true);
    void (async () => {
      try {
        await action();
        // 走全局计数：状态栏、文章库和这里共用同一条刷新路径
        refreshGit();
      } catch (error) {
        showToast(t("toast.gitFailed", { code: errorCode(error) }));
      } finally {
        deps.setBusy(false);
      }
    })();
  };

  const onRoot = (action: (root: string) => Promise<void>): void =>
    run(async () => {
      const root = deps.root();
      if (root) await action(root);
    });

  return { run, onRoot };
}
