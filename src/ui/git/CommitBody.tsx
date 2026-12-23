import { Show } from "solid-js";
import { t } from "../../i18n";
import type { CommitDetail } from "../../ipc";
import { FileTree } from "./FileTree";

export function CommitBody(props: { detail: CommitDetail; onFile: (path: string) => void }) {
  // 标题行已经显示了 subject；正文框里再重复一遍只是噪音。
  // 没有正文时才退回 subject——标题行会被省略号截断，长标题在这里才看得全。
  const message = () => props.detail.body || props.detail.subject;

  return (
    <div class="dvc">
      <div class="dvc__meta">
        <span class="dvc__hash">{props.detail.short}</span>
        <span class="dvc__author">{props.detail.author}</span>
        <span class="dvc__date">{props.detail.date}</span>
        <Show when={props.detail.refs}>
          <span class="dvc__refs">{props.detail.refs}</span>
        </Show>
      </div>
      <pre class="dvc__message">{message()}</pre>
      <div class="dvc__files">
        <div class="git-group">{t("git.files", { n: props.detail.files.length })}</div>
        <FileTree files={props.detail.files} onPick={props.onFile} />
      </div>
    </div>
  );
}
