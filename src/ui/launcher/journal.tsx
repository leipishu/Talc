import { For, Show, createMemo, createSignal } from "solid-js";
import { activityDays } from "../../app/activity";
import { locale, t } from "../../i18n";
import { IconCalendar, IconChevron } from "../icons";
import { Button } from "../kit/core/Button";
import { IconButton } from "../kit/core/IconButton";
import {
  keyOf,
  levelOf,
  monthCells,
  monthStart,
  monthWords,
  shiftMonth,
  totalWords,
  writingStreak,
} from "./journalModel";

function Weekdays() {
  const names = createMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale(), { weekday: "narrow" });
    return Array.from({ length: 7 }, (_, index) => fmt.format(new Date(2024, 0, 1 + index)));
  });
  return (
    <div class="wtb-journal__weekdays">
      <For each={names()}>{(name) => <span>{name}</span>}</For>
    </div>
  );
}

function DayCell(props: { date: Date | null; today: string }) {
  const words = () => (props.date ? (activityDays()[keyOf(props.date)] ?? 0) : 0);
  return (
    <Show
      when={props.date}
      fallback={<span class="wtb-journal__day wtb-journal__day--blank" aria-hidden="true" />}
    >
      {(date) => (
        <div
          class="wtb-journal__day"
          classList={{ "is-today": keyOf(date()) === props.today }}
          data-level={levelOf(words())}
          title={`${date().toLocaleDateString(locale(), {
            month: "long",
            day: "numeric",
          })} · ${t("launcher.wordsTotal", { count: words() })}`}
        >
          <span class="wtb-journal__num">{date().getDate()}</span>
          <Show when={words() > 0}>
            <span class="wtb-journal__words">{words().toLocaleString(locale())}</span>
          </Show>
        </div>
      )}
    </Show>
  );
}

function JournalStats(props: { today: number; month: number; streak: number; total: number }) {
  const number = (value: number) => value.toLocaleString(locale());
  return (
    <dl class="wtb-journal__stats">
      <div>
        <dt>{t("launcher.workbench.wordsToday")}</dt>
        <dd>{number(props.today)}</dd>
      </div>
      <div>
        <dt>{t("launcher.journal.month")}</dt>
        <dd>{number(props.month)}</dd>
      </div>
      <div>
        <dt>{t("launcher.journal.streak")}</dt>
        <dd>
          {props.streak} <small>{t("launcher.journal.dayUnit")}</small>
        </dd>
      </div>
      <div>
        <dt>{t("launcher.journal.total")}</dt>
        <dd>{number(props.total)}</dd>
      </div>
    </dl>
  );
}

/** 写作记录：独立成页的大月历与统计，不复用任何旧卡片或旧热力图。 */
export function Journal() {
  const today = new Date();
  const todayKey = keyOf(today);
  const [cursor, setCursor] = createSignal(monthStart(today));
  const data = () => activityDays();
  const cells = createMemo(() => monthCells(cursor()));
  const month = () => monthWords(data(), cursor());
  const all = () => totalWords(data());
  const streak = () => writingStreak(data(), today);
  const title = () => cursor().toLocaleDateString(locale(), { year: "numeric", month: "long" });
  const move = (months: number) => setCursor(shiftMonth(cursor(), months));
  return (
    <article class="wtb-journal">
      <header class="wtb-journal__head">
        <div>
          <p class="wtb-eyebrow">
            <IconCalendar size={14} />
            {t("launcher.workbench.writing")}
          </p>
          <h1>{title()}</h1>
        </div>
        <div class="wtb-journal__nav">
          <IconButton label={t("launcher.monthPrev")} onClick={() => move(-1)}>
            <IconChevron size={13} />
          </IconButton>
          <Button size="sm" appearance="ghost" onClick={() => setCursor(monthStart(today))}>
            {t("launcher.journal.today")}
          </Button>
          <IconButton label={t("launcher.monthNext")} onClick={() => move(1)}>
            <IconChevron size={13} />
          </IconButton>
        </div>
      </header>
      <JournalStats today={data()[todayKey] ?? 0} month={month()} streak={streak()} total={all()} />
      <section class="wtb-journal__sheet" aria-label={title()}>
        <Weekdays />
        <div class="wtb-journal__days">
          <For each={cells()}>{(date) => <DayCell date={date} today={todayKey} />}</For>
        </div>
        <footer class="wtb-journal__legend">
          <span class="wtb-journal__scale">
            <em>{t("launcher.legendLess")}</em>
            <For each={[0, 1, 2, 3, 4]}>{(level) => <i data-level={level} />}</For>
            <em>{t("launcher.legendMore")}</em>
          </span>
        </footer>
      </section>
    </article>
  );
}
