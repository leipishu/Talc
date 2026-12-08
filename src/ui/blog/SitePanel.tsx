import { Show } from "solid-js";
import { openFolder } from "../../app/document";
import { useMode } from "../../app/modes/context";
import { t } from "../../i18n";
import { vault } from "../../app/vault";
import { Button } from "../kit/core/Button";

function Row(props: { label: string; value: string; title?: string }) {
  return (
    <div class="site__row">
      <span>{props.label}</span>
      <b title={props.title ?? props.value}>{props.value}</b>
    </div>
  );
}

/** 站点面板只回答一件事：这个仓库被识别成了什么。 */
export function SitePanel() {
  const ctx = useMode();
  const site = () => vault()?.site ?? null;

  return (
    <Show
      when={ctx.session.root}
      fallback={
        <div class="panel-empty">
          <p>{t("article.noRepo")}</p>
          <Button size="sm" onClick={() => void openFolder()}>
            {t("article.openFolder")}
          </Button>
        </div>
      }
    >
      <div class="site">
        <Row label={t("site.repo")} value={ctx.session.root ?? ""} />
        <Show when={site()} fallback={<p class="bl-empty">{t("site.unknown")}</p>}>
          {(profile) => (
            <>
              <Row
                label={t("site.framework")}
                value={profile().id === "custom" ? t("site.custom") : profile().name}
              />
              <Row label={t("site.roots")} value={profile().content_roots.join(" / ") || "—"} />
              <Row label={t("site.fields")} value={profile().front_matter} />
              <Row label={t("site.marker")} value={profile().marker} />
            </>
          )}
        </Show>
      </div>
    </Show>
  );
}
