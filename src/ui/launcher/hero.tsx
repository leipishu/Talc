import { Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { MODES } from "../../app/modes/registry";
import type { WorkspaceEntry } from "../../app/workspaces";
import { t } from "../../i18n";
import { IconPen } from "../icons";
import { Button } from "../kit/core/Button";
import type { LauncherActions } from "./actions";
import { ago, docOf } from "./data";

/** 列表顶部的继续写：像纸页抬头一样直接落在主区，不再套旧仪表盘卡片。 */
export function Hero(props: { entry: WorkspaceEntry | null; actions: LauncherActions }) {
  return (
    <Show when={props.entry}>
      {(entry) => (
        <section class="wtb-hero">
          <div>
            <p class="wtb-eyebrow">
              <Dynamic component={MODES[entry().mode].icon} size={14} />
              <span>{t("launcher.resume")}</span>
              <span aria-hidden="true">·</span>
              <span>{MODES[entry().mode].label}</span>
            </p>
            <h2>{entry().name}</h2>
            <p class="wtb-hero__doc">{docOf(entry())}</p>
          </div>
          <div class="wtb-hero__side">
            <time>{ago(entry().lastUsed)}</time>
            <Button
              size="lg"
              tone="accent"
              appearance="solid"
              icon={<IconPen size={13} />}
              onClick={() => props.actions.open(entry())}
            >
              {t("launcher.resume")}
            </Button>
          </div>
        </section>
      )}
    </Show>
  );
}
