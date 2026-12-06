import { For, Show, createEffect, createMemo, createSignal } from "solid-js";
import type { Accessor } from "solid-js";
import { activityDays, dayKey } from "../../app/activity";
import { isDesktop } from "../../ipc";
import { gitLog } from "../../ipc/git";
import { t } from "../../i18n";
import type { LauncherActions } from "./actions";

type Source = "writing" | "commits";

const WEEKS = 15;

/** 15 周 × 7 天，最后一列是本周；列按周排，和 GitHub 的格子一致。 */
function buildDays(): Date[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(today);
  start.setDate(today.getDate() - (WEEKS - 1) * 7 - today.getDay());
  return Array.from({ length: WEEKS * 7 }, (_, i) => {
    const day = new Date(start);
    day.setDate(start.getDate() + i);
    return day;
  });
}

function levelOf(count: number, commits: boolean): number {
  if (count <= 0) return 0;
  if (commits) return count >= 7 ? 4 : count >= 4 ? 3 : count >= 2 ? 2 : 1;
  return count >= 1000 ? 4 : count >= 500 ? 3 : count >= 200 ? 2 : 1;
}

/** 提交数据只在切到「提交」时拉一次；失败就当空，不影响写作热力图。 */
function useCommitCounts(
  source: Accessor<Source>,
  root: Accessor<string | null>,
): Accessor<Record<string, number>> {
  const [counts, setCounts] = createSignal<Record<string, number>>({});
  createEffect(() => {
    if (source() !== "commits") return;
    const path = root();
    if (!path || !isDesktop) {
      setCounts({});
      return;
    }
    void gitLog(path, 200)
      .then((list) => {
        const out: Record<string, number> = {};
        for (const item of list) {
          const key = dayKey(item.time * 1000);
          out[key] = (out[key] ?? 0) + 1;
        }
        setCounts(out);
      })
      .catch(() => setCounts({}));
  });
  return counts;
}

function HeatBody(props: {
  days: Date[];
  counts: Record<string, number>;
  commits: boolean;
  today: string;
  stats: { total: number; week: number; active: number };
  wide: boolean;
}) {
  return (
    <div class="heat__body">
      <div class="heat__grid">
        <For each={props.days}>
          {(date) => {
            const key = dayKey(date.getTime());
            const count = props.counts[key] ?? 0;
            return (
              <span
                class="heat__cell"
                classList={{ "is-future": key > props.today }}
                data-level={levelOf(count, props.commits)}
                title={`${key} · ${count}`}
              />
            );
          }}
        </For>
      </div>
      <Show when={props.wide}>
        <div class="heat__stats">
          <div>
            <b>{props.stats.total}</b>
            <span>{t("launcher.statTotal")}</span>
          </div>
          <div>
            <b>{props.stats.week}</b>
            <span>{t("launcher.statWeek")}</span>
          </div>
          <div>
            <b>{props.stats.active}</b>
            <span>{t("launcher.statActive")}</span>
          </div>
        </div>
      </Show>
    </div>
  );
}

function HeatLegend() {
  return (
    <div class="heat__legend">
      <span>{t("launcher.legendLess")}</span>
      <For each={[0, 1, 2, 3, 4]}>{(level) => <span class="heat__cell" data-level={level} />}</For>
      <span>{t("launcher.legendMore")}</span>
    </div>
  );
}

/** 贡献：本地写作字数，或最近一个博客仓库的 Git 提交（没有 GitHub 授权时的诚实版本）。 */
export function HeatmapBody(props: { actions: LauncherActions; w: number }) {
  const [source, setSource] = createSignal<Source>("writing");
  const commits = useCommitCounts(source, () => props.actions.latestOfMode("blog")?.root ?? null);
  const counts = () => (source() === "writing" ? activityDays() : commits());
  const days = createMemo(buildDays);
  const today = dayKey(Date.now());
  const stats = createMemo(() => {
    const map = counts();
    const total = Object.values(map).reduce((sum, n) => sum + n, 0);
    const from = dayKey(Date.now() - 6 * 86_400_000);
    const week = Object.entries(map)
      .filter(([day]) => day >= from)
      .reduce((sum, [, n]) => sum + n, 0);
    const active = days().filter((date) => (map[dayKey(date.getTime())] ?? 0) > 0).length;
    return { total, week, active };
  });
  const summary = () =>
    source() === "writing"
      ? t("launcher.wordsTotal", { count: stats().total })
      : t("launcher.commitsTotal", { count: stats().total });

  return (
    <>
      <div class="wcard__top">
        <span class="wcard__title">{t("launcher.heatmap")}</span>
        <span class="heat__total">{summary()}</span>
        <div class="heat__source">
          <button
            classList={{ "is-on": source() === "writing" }}
            onClick={() => setSource("writing")}
          >
            {t("launcher.sourceWriting")}
          </button>
          <button
            classList={{ "is-on": source() === "commits" }}
            onClick={() => setSource("commits")}
          >
            {t("launcher.sourceCommits")}
          </button>
        </div>
      </div>

      <Show
        when={source() !== "commits" || isDesktop}
        fallback={<p class="heat__empty">{t("launcher.heatmapDesktop")}</p>}
      >
        <HeatBody
          days={days()}
          counts={counts()}
          commits={source() === "commits"}
          today={today}
          stats={stats()}
          wide={props.w >= 3}
        />
        <HeatLegend />
      </Show>
    </>
  );
}
