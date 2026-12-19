import { createMemo } from "solid-js";
import { activityDays, wordsSince } from "../../app/activity";
import { locale, t } from "../../i18n";
import { Bars } from "./bars";
import { activitySeries, totalWords, writingStreak } from "./journalModel";

/** 写作活动卡：只统计当前工作区（`workspace` 为 mode|root）。 */
export function ActivityPanel(props: { workspace: string }) {
  const data = () => activityDays(props.workspace);
  const today = new Date();
  const number = (value: number) => value.toLocaleString(locale());
  const series = createMemo(() =>
    activitySeries(data(), today, 14).map((point) => ({
      key: point.key,
      label: String(Number(point.key.slice(8))),
      value: point.words,
    })),
  );
  const streak = () => writingStreak(data(), today);
  return (
    <article class="wtb-card wtb-activity">
      <header class="wtb-card__head">
        <div>
          <h2>{t("launcher.detail.activity")}</h2>
          <p>{t("launcher.detail.activityHint")}</p>
        </div>
        <span class="wtb-pill">
          {t("launcher.journal.streak")} {streak()} {t("launcher.journal.dayUnit")}
        </span>
      </header>
      <dl class="wtb-metrics">
        <div>
          <dt>{t("launcher.workbench.wordsToday")}</dt>
          <dd>{number(wordsSince(1, props.workspace))}</dd>
        </div>
        <div>
          <dt>{t("launcher.detail.last7")}</dt>
          <dd>{number(wordsSince(7, props.workspace))}</dd>
        </div>
        <div>
          <dt>{t("launcher.detail.last30")}</dt>
          <dd>{number(wordsSince(30, props.workspace))}</dd>
        </div>
        <div>
          <dt>{t("launcher.journal.total")}</dt>
          <dd>{number(totalWords(data()))}</dd>
        </div>
      </dl>
      <Bars points={series()} label={t("launcher.detail.activityHint")} />
    </article>
  );
}
