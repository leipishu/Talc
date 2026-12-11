import { Show, createSignal } from "solid-js";
import { t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import { showToast } from "../../app/store";
import { openVirtual } from "../../app/modes/store";
import { devStart, devStop, openExternal, type DevCommand, type DevStatus } from "../../ipc";
import { Button } from "../kit/core/Button";

const STATE: Record<string, MessageKey> = {
  stopped: "dev.state.stopped",
  starting: "dev.state.starting",
  running: "dev.state.running",
  failed: "dev.state.failed",
};

/** 动作行：四个按钮一行放不下时换行，而不是把最后一个挤扁。 */
const ACTIONS = {
  display: "flex",
  gap: "4px",
  "flex-wrap": "wrap",
  padding: "2px 8px 4px",
} as const;

/** 依赖没装 / 工具不在 PATH 里时不该让「启动」假装能按。 */
function readyToStart(command: DevCommand | null | undefined): boolean {
  return Boolean(command) && command?.available === true && command?.needs_install !== true;
}

/** 状态 / 命令 / 地址三行。命令是画像算出来的，地址是服务器自己打印的。 */
export function ServerRows(props: {
  status: DevStatus | null;
  command: DevCommand | null | undefined;
}) {
  const state = () => props.status?.state ?? "stopped";
  return (
    <div class="site">
      <div class="site__row">
        <span>{t("dev.state")}</span>
        <b>{t(STATE[state()] ?? "dev.state.stopped")}</b>
      </div>
      <Show when={props.command}>
        {(item) => (
          <div class="site__row" title={item().display}>
            <span>{t("dev.command")}</span>
            <b>{item().display}</b>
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

/** 起停服务器：按钮按下期间置忙，失败时后端已把原因写进日志，这里只提醒一句。 */
function useServerRun(onStatus: (next: DevStatus) => void) {
  const [busy, setBusy] = createSignal(false);

  const run = async (task: () => Promise<DevStatus>): Promise<void> => {
    setBusy(true);
    try {
      const next = await task();
      onStatus(next);
      if (next.state === "failed") showToast(t("dev.startFailed"));
    } catch {
      showToast(t("dev.startFailed"));
    }
    setBusy(false);
  };

  return { busy, run };
}

/** 启动 / 停止 / 预览 / 浏览器：服务器的那四个动作。
 *
 *  依赖没装时「启动」是灰的——`npm run dev` 找不到命令，按下去只会失败。 */
export function ServerActions(props: {
  root: string;
  status: () => DevStatus | null;
  command: () => DevCommand | null | undefined;
  onStatus: (next: DevStatus) => void;
}) {
  const { busy, run } = useServerRun(props.onStatus);
  const state = () => props.status()?.state ?? "stopped";
  const url = () => props.status()?.url ?? "";

  return (
    <div style={ACTIONS}>
      <Button
        size="sm"
        tone="accent"
        disabled={
          busy() ||
          !readyToStart(props.command()) ||
          state() === "starting" ||
          state() === "running"
        }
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
      <Button
        size="sm"
        appearance="ghost"
        disabled={!url()}
        onClick={() => openVirtual("preview", props.root, "right")}
      >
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
