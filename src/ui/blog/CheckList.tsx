import { For, Show, createResource } from "solid-js";
import { t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import { fsRev } from "../../app/store";
import { siteCheck, type SiteIssue } from "../../ipc";

/** 问题码是数据，不是字面量。 */
const tr = (key: string) => t(key as MessageKey);

/** 一条问题：文案来自 `site.issue.<code>`，路径与具体键名原样显示。 */
export function IssueRow(props: { issue: SiteIssue }) {
  return (
    <div class="site__row" title={props.issue.path}>
      <span>{tr(`site.issue.${props.issue.code}`)}</span>
      <b>{props.issue.detail || props.issue.path}</b>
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
    <Show when={issues()?.length} fallback={<p class="art-hint">{t("site.checkEmpty")}</p>}>
      <div class="site">
        <For each={issues()}>{(issue) => <IssueRow issue={issue} />}</For>
      </div>
    </Show>
  );
}
