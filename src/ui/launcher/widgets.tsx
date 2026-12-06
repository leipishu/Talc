import { createSignal, onCleanup, onMount } from "solid-js";
import { dayKey, wordsOn } from "../../app/activity";
import { locale, t } from "../../i18n";

/** 时钟：当前时间、星期，以及今天已经写了多少字。 */
export function ClockBody() {
  const [now, setNow] = createSignal(new Date());
  onMount(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    onCleanup(() => window.clearInterval(timer));
  });
  const time = () => now().toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  const weekday = () => now().toLocaleDateString(locale(), { weekday: "long" });
  const words = () => wordsOn(dayKey(now().getTime()));
  return (
    <>
      <div class="wcard__top">
        <span class="wcard__title">{t("launcher.clock")}</span>
        <span class="wcard__count">{weekday()}</span>
      </div>
      <div class="clock__time">{time()}</div>
      <div class="clock__words">
        {words() > 0 ? t("launcher.clockWords", { count: words() }) : t("launcher.clockEmpty")}
      </div>
    </>
  );
}
