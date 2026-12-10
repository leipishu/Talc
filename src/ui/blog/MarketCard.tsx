import { Show, createEffect, createSignal, onCleanup } from "solid-js";
import { t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import { showToast } from "../../app/store";
import { openExternal, siteThemeCancel, siteThemeInstall, type JobEvent } from "../../ipc";
import { Button } from "../kit/core/Button";
import {
  CARD,
  CARD_FOOT,
  CARD_HEAD,
  CARD_NOTE,
  CARD_RISK,
  CARD_SHOT,
  CARD_TITLE,
} from "./cardStyles";
import type { MarketTheme } from "./marketSource";

/** 安装被拒的原因 → 文案。 */
function reasonText(reason: string | null): MessageKey {
  if (reason === "no_git") return "theme.noGit";
  if (reason === "exists") return "theme.exists";
  return "theme.installFailed";
}

/** 没有真实百分比时，让条子自己缓慢爬（渐近 40%）。
 *
 *  连 GitHub 时慢的往往是握手与协商，那段时间 git 一个字节的进度都不给；
 *  条子一动不动会被当成卡死。爬到 40% 就停，永远不假装完成。 */
function useCreep(job: () => number | null) {
  const [creep, setCreep] = createSignal(0);
  createEffect(() => {
    if (job() === null) {
      setCreep(0);
      return;
    }
    const timer = setInterval(() => {
      setCreep((prev) => (prev >= 40 ? prev : prev + (40 - prev) * 0.06));
    }, 200);
    onCleanup(() => clearInterval(timer));
  });
  return creep;
}

/** 安装：起后台任务、跟着事件走。克隆可能要几十秒，不能同步等。 */
function useInstall(props: {
  root: string;
  theme: MarketTheme;
  event: () => JobEvent | null;
  onInstalled: () => void;
}) {
  const [job, setJob] = createSignal<number | null>(null);
  // 起跑时间：小主题几百 KB，克隆可能在第一帧之前就结束了
  let startedAt = 0;

  const install = async () => {
    startedAt = Date.now();
    try {
      const result = await siteThemeInstall(props.root, props.theme.repo, props.theme.target);
      if (result.job) {
        setJob(result.job);
        return;
      }
      showToast(t(reasonText(result.reason)));
    } catch {
      showToast(t("theme.installFailed"));
    }
  };

  const cancel = () => {
    const id = job();
    if (id) void siteThemeCancel(id);
  };

  // 事件里带的是任务 id：只认自己那一个
  createEffect(() => {
    const event = props.event();
    const id = job();
    if (!event || !id || event.id !== id || event.state === "running") return;

    // 小主题几百 KB，克隆可能在第一帧之前就结束，留够 700ms 让条子走完
    const elapsed = Date.now() - startedAt;
    const wait = event.state === "done" ? Math.max(0, 700 - elapsed) : 0;

    setTimeout(() => {
      setJob(null);
      if (event.state === "done") {
        showToast(t("theme.installDone"));
        props.onInstalled();
      } else if (event.state === "cancelled") {
        showToast(t("theme.cancelled"));
      } else {
        showToast(t("theme.installFailed"));
      }
    }, wait);
  });

  const percent = () => {
    const event = props.event();
    return event && event.id === job() ? (event.percent ?? 0) : null;
  };

  const detail = () => {
    const event = props.event();
    return event && event.id === job() ? event.detail : null;
  };

  // 真实值优先，但只增不减：爬行值与真实值取大的那个
  const creep = useCreep(job);
  const shown = () => Math.max(creep(), percent() ?? 0);

  return { job, install, cancel, shown, detail };
}

/** 安装槽：平时是「安装」，跑起来换成「取消」——进度看卡片底边那条线。 */
function InstallSlot(props: {
  installed: boolean;
  job: () => number | null;
  detail: () => string | null;
  gitOk: boolean;
  onInstall: () => void;
  onCancel: () => void;
}) {
  return (
    <Show
      when={props.job()}
      fallback={
        <Button
          size="sm"
          disabled={props.installed || !props.gitOk}
          title={props.gitOk ? undefined : t("theme.needGit")}
          onClick={props.onInstall}
        >
          {props.installed ? t("theme.installed") : t("theme.install")}
        </Button>
      }
    >
      <span>{props.detail() ?? ""}</span>
      <Button size="sm" appearance="bare" onClick={props.onCancel}>
        {t("theme.cancel")}
      </Button>
    </Show>
  );
}

/** 卡片页脚：安装槽、星数、演示、GitHub。 */
function CardFooter(props: {
  theme: MarketTheme;
  installed: boolean;
  job: () => number | null;
  detail: () => string | null;
  gitOk: boolean;
  onInstall: () => void;
  onCancel: () => void;
}) {
  return (
    <div style={CARD_FOOT}>
      <InstallSlot
        installed={props.installed}
        job={props.job}
        detail={props.detail}
        gitOk={props.gitOk}
        onInstall={props.onInstall}
        onCancel={props.onCancel}
      />
      <span>{`★ ${props.theme.stars}`}</span>
      <Show when={props.theme.demo}>
        {(demo) => (
          <Button size="sm" appearance="bare" onClick={() => void openExternal(demo())}>
            {t("theme.demo")}
          </Button>
        )}
      </Show>
      <Button
        size="sm"
        appearance="bare"
        title={props.theme.repo}
        onClick={() => void openExternal(props.theme.repo)}
      >
        {t("theme.github")}
      </Button>
    </div>
  );
}

/** 卡片底边的进度线：2px，贴着下沿，宽度就是百分比。
 *
 *  比在按钮上写「克隆中 42%」安静得多：卡片布局不动，扫一眼就知道在走。 */
function ProgressLine(props: { percent: number }) {
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(props.percent)}
      aria-valuemin={0}
      aria-valuemax={100}
      style={{
        position: "absolute",
        left: 0,
        bottom: 0,
        height: "2px",
        width: `${Math.max(props.percent, 2)}%`,
        background: "var(--accent)",
        "border-radius": "0 var(--r-sm) var(--r-sm) 0",
        transition: "width 240ms ease-out",
      }}
    />
  );
}

/** 一张市场卡片：宣传图、名称、许可证、摘要、星数、安装 / 进度。 */
export function MarketCard(props: {
  root: string;
  theme: MarketTheme;
  installed: boolean;
  gitOk: boolean;
  event: () => JobEvent | null;
  onInstalled: () => void;
}) {
  const [noShot, setNoShot] = createSignal(false);
  const action = useInstall(props);

  const running = () => action.job() !== null;

  return (
    <div style={running() ? { ...CARD, position: "relative", overflow: "hidden" } : CARD}>
      <Show when={running()}>
        <ProgressLine percent={action.shown()} />
      </Show>
      <Show when={props.theme.preview && !noShot()}>
        <img
          src={props.theme.preview ?? ""}
          alt=""
          loading="lazy"
          decoding="async"
          style={CARD_SHOT}
          onError={() => setNoShot(true)}
        />
      </Show>
      <div style={CARD_HEAD}>
        <span style={CARD_TITLE} title={props.theme.repo}>
          {props.theme.name}
        </span>
        <span style={CARD_RISK}>{props.theme.license}</span>
      </div>
      <Show when={props.theme.summary}>
        <div style={CARD_NOTE}>{props.theme.summary}</div>
      </Show>
      <CardFooter
        theme={props.theme}
        installed={props.installed}
        job={action.job}
        detail={action.detail}
        gitOk={props.gitOk}
        onInstall={() => void action.install()}
        onCancel={action.cancel}
      />
    </div>
  );
}
