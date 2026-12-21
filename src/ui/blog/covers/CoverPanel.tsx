import { Show, createEffect, createMemo, on } from "solid-js";
import { openCovers } from "../../../app/covers";
import { useMode } from "../../../app/modes/context";
import { fsRev } from "../../../app/store";
import { t } from "../../../i18n";
import { isDesktop } from "../../../ipc";
import { Button } from "../../kit/core/Button";
import { coverIndex, coverIndexRoot, coverLoading, loadCovers } from "./coverStore";
import { NO_PRESS } from "./noPress";

interface Counts {
  total: number;
  none: number;
  missing: number;
}

function PanelLinks(props: { root: string; counts: Counts }) {
  return (
    <div style={{ display: "flex", "flex-direction": "column", gap: "6px" }}>
      <Button size="sm" tone="accent" onClick={() => openCovers(props.root, { view: "articles" })}>
        {t("covers.panel.open")}
      </Button>
      <Button
        size="sm"
        appearance="ghost"
        onClick={() => openCovers(props.root, { view: "covers" })}
      >
        {t("covers.panel.byCover")}
      </Button>
      <Button
        size="sm"
        appearance="ghost"
        onClick={() => openCovers(props.root, { view: "articles", status: "none" })}
      >
        {t("covers.panel.noCover")} · {props.counts.none}
      </Button>
      <Button
        size="sm"
        appearance="ghost"
        onClick={() => openCovers(props.root, { view: "articles", status: "repo_missing" })}
      >
        {t("covers.panel.broken")} · {props.counts.missing}
      </Button>
    </div>
  );
}

/** 侧栏「封面」面板：一眼看完成绩（总篇数 / 无封面 / 失效），再跳进工作台。 */
export function CoverPanel() {
  const ctx = useMode();
  const root = () => ctx.session.root ?? "";

  createEffect(() => {
    if (isDesktop && root()) void loadCovers(root());
  });
  createEffect(
    on(
      fsRev,
      () => {
        if (isDesktop && root() && coverIndexRoot() === root()) void loadCovers(root(), true);
      },
      { defer: true },
    ),
  );

  const index = () => (coverIndexRoot() === root() ? coverIndex() : null);
  const counts = createMemo<Counts>(() => {
    const list = index()?.articles ?? [];
    return {
      total: list.length,
      none: list.filter((item) => item.status === "none").length,
      missing: list.filter((item) => item.status === "repo_missing").length,
    };
  });
  const summary = () => {
    if (index()) {
      return t("covers.panel.summary", {
        articles: counts().total,
        missing: counts().none,
        broken: counts().missing,
      });
    }
    return coverLoading() ? t("covers.panel.scanning") : t("covers.loading");
  };

  return (
    <Show when={root()} fallback={<p class="art-hint">{t("covers.panel.noRepo")}</p>}>
      <div class="art-list" style={NO_PRESS}>
        <div
          style={{ display: "flex", "flex-direction": "column", gap: "10px", padding: "8px 6px" }}
        >
          <p class="art-hint" style={{ margin: "0 4px" }}>
            {summary()}
          </p>
          <PanelLinks root={root()} counts={counts()} />
        </div>
      </div>
    </Show>
  );
}
