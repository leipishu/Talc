import {
  For,
  Show,
  createEffect,
  createResource,
  createSignal,
  onCleanup,
  onMount,
  type JSX,
} from "solid-js";
import { listen } from "@tauri-apps/api/event";
import { t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import { showToast } from "../../app/store";
import { openVirtual } from "../../app/modes/store";
import {
  devCommand,
  devLog,
  devStart,
  devStatus,
  devStop,
  openExternal,
  type DevCommand,
  type DevStatus,
} from "../../ipc";
import { Button } from "../kit/core/Button";
import { parseAnsi } from "./ansi";

const STATE: Record<string, MessageKey> = {
  stopped: "dev.state.stopped",
  starting: "dev.state.starting",
  running: "dev.state.running",
  failed: "dev.state.failed",
};

/** 终端的样子：深底、等宽、行距松一点，颜色由 ANSI 解析给出。 */
const TERMINAL: JSX.CSSProperties = {
  background: "#131315",
  border: "1px solid var(--stroke)",
  "border-radius": "var(--r-sm)",
  padding: "8px 10px",
  "font-family": "var(--font-mono)",
  "font-size": "11.5px",
  "line-height": "1.65",
  "max-height": "260px",
  overflow: "auto",
  color: "#c8ccd4",
  "white-space": "pre-wrap",
  "word-break": "break-all",
};

/** 状态与两个动作：启动 / 停止 / 打开。
 *
 *  `available = false` 时「启动」是灰的：命令不在 PATH 里，按下去只会
 *  得到一句 `program not found`，那是应用该自己说清楚的事。 */
function DevControls(props: {
  root: string;
  status: () => DevStatus | null;
  available: boolean;
  onStatus: (next: DevStatus) => void;
  onPreview: () => void;
}) {
  const [busy, setBusy] = createSignal(false);
  const state = () => props.status()?.state ?? "stopped";
  const url = () => props.status()?.url ?? "";

  const run = async (task: () => Promise<DevStatus>) => {
    setBusy(true);
    try {
      const next = await task();
      props.onStatus(next);
      // 起不来时后端已经把原因写进日志，这里只提醒一句
      if (next.state === "failed") showToast(t("dev.startFailed"));
    } catch {
      showToast(t("dev.startFailed"));
    }
    setBusy(false);
  };

  return (
    <div class="art-new">
      <Button
        size="sm"
        disabled={busy() || !props.available || state() === "starting" || state() === "running"}
        onClick={() => void run(() => devStart(props.root))}
      >
        {t("dev.start")}
      </Button>
      <Button
        size="sm"
        appearance="ghost"
        disabled={busy() || state() === "stopped"}
        onClick={() => void run(() => devStop(props.root))}
      >
        {t("dev.stop")}
      </Button>
      <Button size="sm" appearance="ghost" disabled={!url()} onClick={props.onPreview}>
        {t("preview.open")}
      </Button>
      <Button
        size="sm"
        appearance="bare"
        disabled={!url()}
        onClick={() => void openExternal(url())}
      >
        {t("dev.open")}
      </Button>
    </div>
  );
}

/** 服务器输出：终端样式，按 ANSI 上色，自动滚到底。 */
function DevLog(props: { root: string; tick: number }) {
  const [lines] = createResource(
    () => [props.root, props.tick] as const,
    ([path]) => devLog(path),
  );
  const tail = () => (lines() ?? []).slice(-200);
  let box: HTMLDivElement | undefined;

  // 每次拉到新输出就贴底，省得用户自己滚
  createEffect(() => {
    const fresh = lines();
    if (box && fresh) box.scrollTop = box.scrollHeight;
  });

  return (
    <Show when={tail().length > 0} fallback={<p class="art-hint">{t("dev.logEmpty")}</p>}>
      <div style={TERMINAL} ref={box}>
        <For each={tail()}>
          {(line) => (
            <div>
              <For each={parseAnsi(line)}>
                {(span) => (
                  <span
                    style={{
                      color: span.color,
                      "font-weight": span.bold ? "600" : undefined,
                      "text-decoration": span.underline ? "underline" : undefined,
                    }}
                  >
                    {span.text}
                  </span>
                )}
              </For>
            </div>
          )}
        </For>
      </div>
    </Show>
  );
}

/** 状态 / 命令 / 地址三行。命令是画像算出来的，地址是服务器自己打印的。 */
function ServerRows(props: { status: DevStatus | null; command: DevCommand | null | undefined }) {
  const state = () => props.status?.state ?? "stopped";
  return (
    <div class="site">
      <div class="site__row">
        <span>{t("dev.state")}</span>
        <b>{t(STATE[state()] ?? "dev.state.stopped")}</b>
      </div>
      <Show when={props.command}>
        {(item) => (
          <div class="site__row" title={`${item().program} ${item().args.join(" ")}`}>
            <span>{t("dev.command")}</span>
            <b>{`${item().program} ${item().args.join(" ")}`}</b>
          </div>
        )}
      </Show>
      <Show when={props.status?.url}>
        {(url) => (
          <div class="site__row" title={url()}>
            <span>{t("dev.url")}</span>
            <b>{url()}</b>
          </div>
        )}
      </Show>
    </div>
  );
}

/** 预览页签里的服务器面板：状态、命令、动作、终端输出。
 *
 *  画面在「预览」标签里，不嵌在这里——两件事分开，各占一屏。 */
export function DevPanel(props: { root: string }) {
  const [status, setStatus] = createSignal<DevStatus | null>(null);
  const [tick, setTick] = createSignal(0);
  const [command] = createResource(
    () => props.root,
    (path) => devCommand(path),
  );

  onMount(() => {
    void devStatus(props.root)
      .then(setStatus)
      .catch(() => setStatus(null));
    const timer = setInterval(() => setTick((value) => value + 1), 1000);
    let unlisten: (() => void) | undefined;
    void listen<DevStatus>("dev://status", (event) => setStatus(event.payload)).then((off) => {
      unlisten = off;
    });
    onCleanup(() => {
      clearInterval(timer);
      unlisten?.();
    });
  });

  // 命令不在 PATH 里时给出名字：界面上要能说"没找到 hugo"，而不是只留一句报错
  const missing = () => {
    const item = command();
    return item && !item.available ? item.tool : null;
  };

  return (
    <>
      <ServerRows status={status()} command={command()} />
      <Show when={missing()}>
        {(tool) => <p class="art-hint">{t("dev.missing", { tool: tool() })}</p>}
      </Show>
      <Show when={command()} fallback={<p class="art-hint">{t("dev.noCommand")}</p>}>
        <DevControls
          root={props.root}
          status={status}
          available={command()?.available ?? false}
          onStatus={setStatus}
          onPreview={() => openVirtual("preview", props.root, "right")}
        />
      </Show>
      <DevLog root={props.root} tick={tick()} />
    </>
  );
}
