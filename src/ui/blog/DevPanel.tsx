import { For, Show, createResource, createSignal, onCleanup, onMount } from "solid-js";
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
  type DevStatus,
} from "../../ipc";
import { Button } from "../kit/core/Button";

const STATE: Record<string, MessageKey> = {
  stopped: "dev.state.stopped",
  starting: "dev.state.starting",
  running: "dev.state.running",
  failed: "dev.state.failed",
};

/** 状态与两个动作：启动 / 停止 / 打开。 */
function DevControls(props: {
  root: string;
  status: () => DevStatus | null;
  onStatus: (next: DevStatus) => void;
  onPreview: () => void;
}) {
  const [busy, setBusy] = createSignal(false);
  const command = () => props.status()?.state ?? "stopped";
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
        disabled={busy() || command() === "starting" || command() === "running"}
        onClick={() => void run(() => devStart(props.root))}
      >
        {t("dev.start")}
      </Button>
      <Button
        size="sm"
        appearance="ghost"
        disabled={busy() || command() === "stopped"}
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

/** 服务器输出：只留最后十几行，够看出为什么起不来。 */
function DevLog(props: { root: string; tick: number }) {
  const [lines] = createResource(
    () => [props.root, props.tick] as const,
    ([path]) => devLog(path),
  );
  const tail = () => (lines() ?? []).slice(-14);

  return (
    <Show when={tail().length > 0} fallback={<p class="art-hint">{t("dev.logEmpty")}</p>}>
      <div
        class="art-hint"
        style={{ "font-family": "var(--font-mono)", "white-space": "pre-wrap" }}
      >
        <For each={tail()}>{(line) => <div>{line}</div>}</For>
      </div>
    </Show>
  );
}

/** 预览页签里的服务器面板：状态、命令、动作、日志。
 *
 *  预览画面（iframe）在 M4：它要先知道服务器有没有起来，
 *  这里就是那个「知道」的地方。 */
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

  const state = () => status()?.state ?? "stopped";

  return (
    <>
      <div class="site">
        <div class="site__row">
          <span>{t("dev.state")}</span>
          <b>{t(STATE[state()] ?? "dev.state.stopped")}</b>
        </div>
        <Show when={command()}>
          {(item) => (
            <div class="site__row" title={`${item().program} ${item().args.join(" ")}`}>
              <span>{t("dev.command")}</span>
              <b>{`${item().program} ${item().args.join(" ")}`}</b>
            </div>
          )}
        </Show>
        <Show when={status()?.url}>
          {(url) => (
            <div class="site__row" title={url()}>
              <span>{t("dev.url")}</span>
              <b>{url()}</b>
            </div>
          )}
        </Show>
      </div>
      <Show when={command()} fallback={<p class="art-hint">{t("dev.noCommand")}</p>}>
        <DevControls
          root={props.root}
          status={status}
          onStatus={setStatus}
          onPreview={() => openVirtual("preview", props.root)}
        />
      </Show>
      <DevLog root={props.root} tick={tick()} />
    </>
  );
}
