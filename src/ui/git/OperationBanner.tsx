import { Show } from "solid-js";
import { t } from "../../i18n";
import { Button } from "../kit/core/Button";
import type { Git } from "./useGit";

function operationLabel(kind: string): string {
  switch (kind) {
    case "merge":
      return t("git.operationMerge");
    case "rebase":
      return t("git.operationRebase");
    case "cherry-pick":
      return t("git.operationCherryPick");
    case "revert":
      return t("git.operationRevert");
    default:
      return kind;
  }
}

/** 进行中的操作横幅：继续 / 跳过 / 中止。合并冲突解决完点「继续」即可收尾。 */
export function OperationBanner(props: { git: Git }) {
  return (
    <Show when={props.git.repoOperation()}>
      {(state) => (
        <div class="git-op">
          <div class="git-op__head">
            <span class="git-op__title">
              {operationLabel(state().kind)}
              <Show when={state().step && state().total}>
                {" · "}
                {t("git.operationStep", {
                  step: state().step ?? 0,
                  total: state().total ?? 0,
                })}
              </Show>
            </span>
            <Show when={state().head}>
              <span class="git-op__hash">{state().head}</span>
            </Show>
          </div>
          <div class="git-op__actions">
            <Button size="sm" tone="accent" onClick={() => props.git.operation("continue")}>
              {t("git.continue")}
            </Button>
            <Show when={state().kind !== "merge"}>
              <Button size="sm" appearance="ghost" onClick={() => props.git.operation("skip")}>
                {t("git.skip")}
              </Button>
            </Show>
            <Button
              size="sm"
              appearance="ghost"
              tone="danger"
              onClick={() => props.git.operation("abort")}
            >
              {t("git.abort")}
            </Button>
          </div>
        </div>
      )}
    </Show>
  );
}
