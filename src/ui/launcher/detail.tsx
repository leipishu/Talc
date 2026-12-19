import { Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { dayKey, wordsOn } from "../../app/activity";
import { MODES } from "../../app/modes/registry";
import type { WorkspaceEntry } from "../../app/workspaces";
import { locale, t } from "../../i18n";
import { IconChevron, IconNote, IconPen } from "../icons";
import { Button } from "../kit/core/Button";
import type { LauncherActions } from "./actions";
import { ago, docOf } from "./data";
import { IconStar } from "./star";

function WorkspaceFacts(props: { entry: WorkspaceEntry }) {
  const entry = () => props.entry;
  const words = () => wordsOn(dayKey(Date.now()));
  const tabs = () =>
    entry().tabs > 0 ? t("launcher.tabs", { count: entry().tabs }) : t("launcher.blank");
  return (
    <dl class="wtb-facts">
      <div>
        <dt>{t("launcher.workbench.kind")}</dt>
        <dd>{MODES[entry().mode].label}</dd>
      </div>
      <div>
        <dt>{t("launcher.workbench.tags")}</dt>
        <dd>{tabs()}</dd>
      </div>
      <div>
        <dt>{t("launcher.workbench.modified")}</dt>
        <dd>{ago(entry().lastUsed)}</dd>
      </div>
      <div>
        <dt>{t("launcher.workbench.wordsToday")}</dt>
        <dd>{words().toLocaleString(locale())}</dd>
      </div>
    </dl>
  );
}

/** 在主区里看一个工作区：像纸页抬头一样展开属性与最近文档，不直接替用户进入。 */
export function WorkspaceDetail(props: {
  entry: WorkspaceEntry;
  actions: LauncherActions;
  onBack: () => void;
}) {
  const entry = () => props.entry;
  return (
    <article class="wtb-detail">
      <button type="button" class="ui-hit wtb-back" onClick={props.onBack}>
        <IconChevron size={12} />
        {t("notes.cmd.back")}
      </button>
      <p class="wtb-eyebrow">
        <Dynamic component={MODES[entry().mode].icon} size={14} />
        <span>{MODES[entry().mode].label}</span>
        <span aria-hidden="true">·</span>
        <span>{ago(entry().lastUsed)}</span>
      </p>
      <div class="wtb-detail__head">
        <div>
          <h1>
            {entry().name}
            <Show when={entry().pinned}>
              <IconStar size={16} />
            </Show>
          </h1>
          <p class="wtb-detail__path">{entry().root}</p>
        </div>
        <Button
          size="lg"
          tone="accent"
          appearance="solid"
          icon={<IconPen size={14} />}
          onClick={() => props.actions.open(entry())}
        >
          {t("launcher.resume")}
        </Button>
      </div>
      <section class="wtb-detail__focus">
        <p class="wtb-label">{t("notes.bookmarks.recent")}</p>
        <p class="wtb-detail__doc">
          <IconNote size={16} />
          <span>{docOf(entry())}</span>
        </p>
      </section>
      <WorkspaceFacts entry={entry()} />
    </article>
  );
}
