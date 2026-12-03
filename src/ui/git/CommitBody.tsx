import { For, Show } from "solid-js";
import type { CommitDetail, FileStat } from "../../ipc";
import { t } from "../../i18n";

/** 增删条：一眼看出这个文件改得多不多。 */
function StatBar(props: { file: FileStat; max: number }) {
  return (
    <span class="dvc__bar">
      <span class="dvc__bar-add" style={{ width: `${(props.file.add / props.max) * 100}%` }} />
      <span class="dvc__bar-del" style={{ width: `${(props.file.del / props.max) * 100}%` }} />
    </span>
  );
}

export function CommitBody(props: { detail: CommitDetail; onFile: (path: string) => void }) {
  // 标题行已经显示了 subject；正文框里再重复一遍只是噪音。
  // 没有正文时才退回 subject——标题行会被省略号截断，长标题在这里才看得全。
  const message = () => props.detail.body || props.detail.subject;
  const max = () => Math.max(1, ...props.detail.files.map((file) => file.add + file.del));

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
        <For each={props.detail.files}>
          {(file) => (
            <button class="dvc__file" title={file.path} onClick={() => props.onFile(file.path)}>
              <span class="dvs__flag" data-status={file.status}>
                {file.status}
              </span>
              <span class="dvc__path">{file.path}</span>
              <StatBar file={file} max={max()} />
              <span class="dvs__railstats">
                <b>+{file.add}</b>
                <i>−{file.del}</i>
              </span>
            </button>
          )}
        </For>
      </div>
    </div>
  );
}
