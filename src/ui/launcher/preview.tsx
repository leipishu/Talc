import { Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { dayKey, wordsOn } from "../../app/activity";
import { MODES } from "../../app/modes/registry";
import type { WorkspaceEntry } from "../../app/workspaces";
import { locale, t } from "../../i18n";
import { IconPen } from "../icons";
import { Button } from "../kit/core/Button";
import type { LauncherActions } from "./actions";
import { ago, docOf } from "./data";

function Fact(props: { label: string; value: string; mono?: boolean }) {
  return (
    <div class="wcard__top">
      <span class="wcard__mode">{props.label}</span>
      <span class="wcard__count" classList={{ wcard__path: props.mono }} title={props.value}>
        {props.value}
      </span>
    </div>
  );
}

/** 预览：跟随列表选中项；没有选中时展示当前排序里的第一条。 */
export function Preview(props: { entry: WorkspaceEntry | null; actions: LauncherActions }) {
  const words = () => wordsOn(dayKey(Date.now()));
  return (
    <aside class="side wtb-preview" aria-label={t("launcher.workbench.preview")}>
      <div class="wcard__title">{t("launcher.workbench.preview")}</div>
      <Show
        when={props.entry}
        fallback={<p class="empty__text">{t("launcher.workbench.emptyPreview")}</p>}
      >
        {(entry) => (
          <>
            <div class="wcard__body">
              <i class="wtb-mark" data-mode={entry().mode}>
                <Dynamic component={MODES[entry().mode].icon} size={20} />
              </i>
              <div class="wcard__name">{entry().name}</div>
              <div class="wcard__path">{entry().root}</div>
            </div>
            <div class="wcard__body">
              <Fact label={t("launcher.workbench.kind")} value={MODES[entry().mode].label} />
              <Fact
                label={t("launcher.workbench.tags")}
                value={
                  entry().tabs > 0
                    ? t("launcher.tabs", { count: entry().tabs })
                    : t("launcher.blank")
                }
              />
              <Fact label={t("launcher.workbench.recentDoc")} value={docOf(entry())} mono />
              <Fact label={t("launcher.workbench.modified")} value={ago(entry().lastUsed)} />
              <Fact
                label={t("launcher.workbench.wordsToday")}
                value={words().toLocaleString(locale())}
              />
            </div>
            <div class="wcard__foot">
              <Button
                tone="accent"
                appearance="solid"
                icon={<IconPen size={13} />}
                onClick={() => props.actions.open(entry())}
              >
                {t("launcher.resume")}
              </Button>
            </div>
          </>
        )}
      </Show>
    </aside>
  );
}
