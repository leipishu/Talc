import { Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { dayKey, wordsOn } from "../../app/activity";
import { MODES } from "../../app/modes/registry";
import type { WorkspaceEntry } from "../../app/workspaces";
import { locale, t } from "../../i18n";
import { IconChevron, IconPen } from "../icons";
import { Button } from "../kit/core/Button";
import type { LauncherActions } from "./actions";
import { ago, docOf } from "./data";
import { BlogPanel } from "./detailBlog";
import { NotesPanel } from "./detailNotes";
import { IconStar } from "./star";

function SimpleInfo(props: { entry: WorkspaceEntry }) {
  const entry = () => props.entry;
  const words = () => wordsOn(dayKey(Date.now()));
  return (
    <div class="wtb-cards">
      <article class="wtb-card wtb-card--full">
        <header class="wtb-card__head">
          <div>
            <h2>{t("launcher.detail.basics")}</h2>
            <p>{MODES[entry().mode].label}</p>
          </div>
        </header>
        <dl class="wtb-facts">
          <div>
            <dt>{t("launcher.workbench.kind")}</dt>
            <dd>{MODES[entry().mode].label}</dd>
          </div>
          <div>
            <dt>{t("notes.bookmarks.recent")}</dt>
            <dd>{docOf(entry())}</dd>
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
      </article>
    </div>
  );
}

/** 工作区详情：按模式展开不同深度；侧栏只负责选中，进入工作区统一走这里的动作。 */
export function WorkspaceDetail(props: {
  entry: WorkspaceEntry;
  actions: LauncherActions;
  onBack: () => void;
}) {
  const entry = () => props.entry;
  return (
    <article class="wtb-detail">
      <Button
        class="wtb-back"
        size="sm"
        appearance="bare"
        icon={<IconChevron size={12} />}
        onClick={props.onBack}
      >
        {t("notes.cmd.back")}
      </Button>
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
      <Show when={entry().mode === "simple"}>
        <SimpleInfo entry={entry()} />
      </Show>
      <Show when={entry().mode === "notes"}>
        <NotesPanel entry={entry()} actions={props.actions} />
      </Show>
      <Show when={entry().mode === "blog"}>
        <BlogPanel entry={entry()} actions={props.actions} />
      </Show>
    </article>
  );
}
