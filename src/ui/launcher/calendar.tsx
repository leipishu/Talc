import { For, createMemo, createSignal } from "solid-js";
import { activityDays, dayKey, wordsOn } from "../../app/activity";
import { locale, t } from "../../i18n";
import { IconChevron } from "../icons";

function levelOf(words: number): number {
  if (words <= 0) return 0;
  return words >= 1000 ? 4 : words >= 500 ? 3 : words >= 200 ? 2 : 1;
}

function monthStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function MonthGrid(props: { cursor: Date }) {
  const today = dayKey(Date.now());
  const cells = createMemo(() => {
    const first = props.cursor;
    const offset = (first.getDay() + 6) % 7;
    const total = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const out: (Date | null)[] = Array.from({ length: offset }, () => null);
    for (let day = 1; day <= total; day++) {
      out.push(new Date(first.getFullYear(), first.getMonth(), day));
    }
    while (out.length % 7 !== 0) out.push(null);
    return out;
  });
  const weekdays = createMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale(), { weekday: "narrow" });
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2024, 0, 1 + i)));
  });

  return (
    <>
      <div class="cal__weekdays">
        <For each={weekdays()}>{(day) => <span>{day}</span>}</For>
      </div>
      <div class="cal__grid">
        <For each={cells()}>
          {(date) =>
            date ? (
              <span
                class="cal__cell"
                classList={{ "is-today": dayKey(date.getTime()) === today }}
                data-level={levelOf(wordsOn(dayKey(date.getTime())))}
                title={`${date.toLocaleDateString(locale(), {
                  month: "long",
                  day: "numeric",
                })} · ${t("launcher.wordsTotal", { count: wordsOn(dayKey(date.getTime())) })}`}
              >
                <span class="cal__num">{date.getDate()}</span>
              </span>
            ) : (
              <span class="cal__cell cal__cell--blank" />
            )
          }
        </For>
      </div>
    </>
  );
}

/** 日历：当前月网格，今天描边，写过字的日子点一个点。 */
export function CalendarBody() {
  const [cursor, setCursor] = createSignal(monthStart(new Date()));
  const words = createMemo(() =>
    Object.values(activityDays()).reduce((sum, count) => sum + count, 0),
  );
  const title = () => cursor().toLocaleDateString(locale(), { year: "numeric", month: "long" });
  const shift = (months: number) =>
    setCursor(new Date(cursor().getFullYear(), cursor().getMonth() + months, 1));

  return (
    <>
      <div class="wtb-mod__head">
        <span class="wcard__title">{t("launcher.calendar")}</span>
        <span class="wtb-mod__meta cal__month">{title()}</span>
        <span class="cal__nav">
          <button title={t("launcher.monthPrev")} onClick={() => shift(-1)}>
            <IconChevron size={12} />
          </button>
          <button title={t("launcher.monthNext")} onClick={() => shift(1)}>
            <IconChevron size={12} />
          </button>
        </span>
      </div>
      <MonthGrid cursor={cursor()} />
      <div class="cal__writing">
        <span>
          {t("launcher.writing")} · {t("launcher.wordsTotal", { count: words() })}
        </span>
        <span class="cal__scale">
          <em>{t("launcher.legendLess")}</em>
          <For each={[0, 1, 2, 3, 4]}>{(level) => <i data-level={level} />}</For>
          <em>{t("launcher.legendMore")}</em>
        </span>
      </div>
    </>
  );
}
