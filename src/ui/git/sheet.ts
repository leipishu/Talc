import type { CommitDetail, StructuredDiff } from "../../ipc";

/** 抽屉里正在看的东西：一份 diff，或者一次提交的详情。 */
export interface DiffSheetState {
  kind: "diff";
  diff: StructuredDiff;
  title: string;
  subtitle?: string;
  /** 从提交详情点进来时，可以退回详情 */
  back?: CommitDetail;
  /** 工作区单文件差异：允许逐块暂存 / 取消暂存（记录文件与当前看的是哪一侧）。 */
  partial?: { file: string; staged: boolean };
}

export interface CommitSheetState {
  kind: "commit";
  detail: CommitDetail;
}

export type SheetState = DiffSheetState | CommitSheetState;
