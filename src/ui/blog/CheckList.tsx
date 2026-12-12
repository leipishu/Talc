import { For, Show, createResource } from "solid-js";
import { t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import { fsRev } from "../../app/store";
import { siteCheck, type SiteIssue } from "../../ipc";

/** 问题码是数据，不是字面量。 */
const tr = (key: string) => t(key as MessageKey);

/** 一条问题：一句话说清是什么，具体键名 / 文件跟在下面。
 *
 *  控制台是宽栏，不再套 `.site__row` 的键值两列——那套 76px 标签列
 *  装不下整句，`_index.md 与 index.md 同时存在` 会被压成六行。
 *  列布局走内联样式：样式棘轮只减不增（见 cardStyles.ts 的同一处理）。 */
export function IssueRow(props: { issue: SiteIssue }) {
  return (
    <div
      class="check__item"
      data-level={props.issue.level}
      title={props.issue.path}
      style={{ "flex-direction": "column", gap: "2px" }}
    >
      <span class="check__message">{tr(`site.issue.${props.issue.code}`)}</span>
      <span class="check__line">{props.issue.detail || props.issue.path}</span>
    </div>
  );
}

/** 检查页签：只有把整个仓库放在一起才看得出来的问题。 */
export function CheckList(props: { root: string }) {
  const [issues] = createResource(
    () => [props.root, fsRev()] as const,
    ([path]) => siteCheck(path),
  );

  return (
    <Show when={issues()?.length} fallback={<p class="empty-state">{t("site.checkEmpty")}</p>}>
      <div class="site">
        <For each={issues()}>{(issue) => <IssueRow issue={issue} />}</For>
      </div>
    </Show>
  );
}
