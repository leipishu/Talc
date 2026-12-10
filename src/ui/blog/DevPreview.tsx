import { Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { listen } from "@tauri-apps/api/event";
import { t } from "../../i18n";
import { openVirtual } from "../../app/modes/store";
import { devFrameBlocked, devStatus, openExternal, type DevStatus } from "../../ipc";
import { Button } from "../kit/core/Button";

/** 预览标签的正文：一个 iframe，指向开发服务器。
 *
 *  服务器不在跑时不给空白页，而是一句话说明——空白页会被当成「坏了」。
 *  有些站点发 `X-Frame-Options`，那时 iframe 一定是空白，所以先用 HEAD 问一句，
 *  被禁止就换成「在浏览器打开」。 */
export function DevPreview(props: { root: string }) {
  const [status, setStatus] = createSignal<DevStatus | null>(null);
  const [blocked, setBlocked] = createSignal(false);

  onMount(() => {
    void devStatus(props.root)
      .then(setStatus)
      .catch(() => setStatus(null));
    let unlisten: (() => void) | undefined;
    void listen<DevStatus>("dev://status", (event) => setStatus(event.payload)).then((off) => {
      unlisten = off;
    });
    onCleanup(() => unlisten?.());
  });

  createEffect(() => {
    const url = status()?.url;
    if (!url) {
      setBlocked(false);
      return;
    }
    void devFrameBlocked(url)
      .then(setBlocked)
      .catch(() => setBlocked(false));
  });

  return (
    <Show
      when={status()?.url}
      fallback={
        <div class="art-hint">
          <div>{t("preview.notRunning")}</div>
          <Button size="sm" onClick={() => openVirtual("console", props.root)}>
            {t("console.open")}
          </Button>
        </div>
      }
    >
      {(url) => (
        <Show
          when={blocked()}
          fallback={
            <iframe
              src={url()}
              title={t("preview.title")}
              style={{ flex: "1", width: "100%", border: "0", "min-height": "0" }}
            />
          }
        >
          <div class="art-hint">
            <div>{t("preview.blocked")}</div>
            <Button size="sm" onClick={() => void openExternal(url())}>
              {t("dev.open")}
            </Button>
          </div>
        </Show>
      )}
    </Show>
  );
}
