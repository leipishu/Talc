import { For, Show, createEffect, createSignal, on } from "solid-js";
import { gitGen } from "../../app/gitState";
import { t } from "../../i18n";
import { gitCompare, type CompareResult } from "../../ipc";
import { Button } from "../kit/core/Button";
import { Dialog } from "../kit/overlay/Dialog";
import { reportFailure } from "./actions/sheets";
import type { Git } from "./useGit";

function CommitList(props: { result: CompareResult; onCommit: (hash: string) => void }) {
  return (
    <div class="gcmp__col">
      <div class="gcmp__title">{t("git.compareCommits", { n: props.result.commits.length })}</div>
      <Show
        when={props.result.commits.length > 0}
        fallback={<p class="gempty">{t("git.compareNoCommits")}</p>}
      >
        <ul class="git-list">
          <For each={props.result.commits}>
            {(commit) => (
              <li>
                <button
                  type="button"
                  class="git-row"
                  title={commit.hash}
                  onClick={() => props.onCommit(commit.hash)}
                >
                  <span class="git-history__hash">{commit.short}</span>
                  <span class="git-path">{commit.subject}</span>
                  <span class="git-history__author">{commit.author}</span>
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </div>
  );
}

function FileList(props: { result: CompareResult; onFile: (path: string) => void }) {
  return (
    <div class="gcmp__col">
      <div class="gcmp__title">{t("git.files", { n: props.result.files.length })}</div>
      <Show
        when={props.result.files.length > 0}
        fallback={<p class="gempty">{t("git.compareNoFiles")}</p>}
      >
        <ul class="git-list">
          <For each={props.result.files}>
            {(file) => (
              <li>
                <button
                  type="button"
                  class="git-row"
                  title={file.path}
                  onClick={() => props.onFile(file.path)}
                >
                  <span class="git-flag">{file.status}</span>
                  <span class="git-path">{file.path}</span>
                  <span class="gcmp__stat">
                    <b>+{file.add}</b> <i>−{file.del}</i>
                  </span>
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </div>
  );
}

/** 比较视图：`base → head` 的领先/落后、head 独有提交与文件差异。 */
export function CompareView(props: { git: Git }) {
  const [result, setResult] = createSignal<CompareResult | null>(null);
  const target = () => props.git.compare();

  createEffect(
    on(
      () => [target(), gitGen()] as const,
      ([current]) => {
        const dir = props.git.root();
        if (!current || !dir) {
          setResult(null);
          return;
        }
        setResult(null);
        void gitCompare(dir, current.base, current.head).then(setResult).catch(reportFailure);
      },
    ),
  );

  const title = () => {
    const current = target();
    return current ? `${current.base} → ${current.head}` : t("git.compare");
  };

  return (
    <Show when={target()}>
      {(current) => (
        <Dialog label={title()} size="lg" class="gcmp" onClose={() => props.git.closeCompare()}>
          <header class="gcmp__head">
            <span class="gcmp__kind">{t("git.compare")}</span>
            <span class="gcmp__range" title={title()}>
              {title()}
            </span>
            <Show when={result()}>
              {(value) => (
                <span class="gcmp__counts">
                  ↑{value().ahead} ↓{value().behind}
                </span>
              )}
            </Show>
            <Button size="sm" appearance="ghost" onClick={() => props.git.closeCompare()}>
              {t("git.close")}
            </Button>
          </header>
          <Show when={result()} fallback={<p class="empty-state">{t("git.loading")}</p>}>
            {(value) => (
              <div class="gcmp__body">
                <CommitList result={value()} onCommit={(hash) => props.git.openCommitHash(hash)} />
                <FileList
                  result={value()}
                  onFile={(file) => props.git.openCompareFile(current().base, current().head, file)}
                />
              </div>
            )}
          </Show>
        </Dialog>
      )}
    </Show>
  );
}
