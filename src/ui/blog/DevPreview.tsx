import { Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { listen } from "@tauri-apps/api/event";
import { t } from "../../i18n";
import { openVirtual } from "../../app/modes/store";
import {
  devFrameBlocked,
  devStatus,
  openExternal,
  previewPath,
  previewProxy,
  type DevStatus,
} from "../../ipc";
import { Button } from "../kit/core/Button";

/** 预览标签的正文：一个 iframe，指向开发服务器。
 *
 *  服务器不在跑时不给空白页，而是一句话说明——空白页会被当成「坏了」。
 *  有些站点发 `X-Frame-Options`，那时 iframe 一定是空白，所以先用 HEAD 问一句，
 *  被禁止就换成「在浏览器打开」。 */

/** 把根地址与代理记下的路径接起来。路径总是以 `/` 开头，根地址可能带结尾斜杠。 */
const join = (base: string, path: string): string => {
  const root = base.replace(/\/+$/, "");
  return path.startsWith("/") ? `${root}${path}` : `${root}/${path}`;
};

/** 画面本体：一条工具条 + iframe。
 *
 *  iframe 里的链接可能把页面点走（跨域拦不住），所以留一个「重新加载」拉回来。
 *  拉回来落在**哪一页**由代理决定：跨源 iframe 读不到自己的地址，只有转发端口
 *  知道用户最后停在哪篇文章（`previewPath`）。 */
function FrameView(props: { base: string | null; upstream: string }) {
  let frame: HTMLIFrameElement | undefined;

  // 代理没起来（浏览器模式、端口被占）时退回直连：只能回根，至少不会白屏
  const reload = () => {
    const element = frame;
    if (!element) return;
    void previewPath()
      .then((path) => {
        element.src = join(props.base ?? props.upstream, path);
      })
      .catch(() => {
        element.src = props.base ?? props.upstream;
      });
  };

  // 「在浏览器打开」也停在当前页：地址从代理拿，指向站点本身而不是转发端口，
  // 应用关掉之后那个链接仍然有效
  const open = () => {
    void previewPath()
      .then((path) => openExternal(join(props.upstream, path)))
      .catch(() => openExternal(props.upstream));
  };

  return (
    <>
      <div class="art-new">
        <Button size="sm" appearance="bare" onClick={reload}>
          {t("preview.reload")}
        </Button>
        <Button size="sm" appearance="bare" onClick={open}>
          {t("dev.open")}
        </Button>
      </div>
      <Show when={props.base} fallback={<div class="editor-host" />}>
        {(src) => (
          <iframe
            ref={(element) => (frame = element)}
            src={src()}
            title={t("preview.title")}
            style={{ flex: "1", width: "100%", border: "0", "min-height": "0" }}
          />
        )}
      </Show>
    </>
  );
}

/** 开发服务器的状态 + iframe 实际该加载的地址。
 *
 *  iframe 指向本地转发端口而不是站点本身：跨源 iframe 读不到自己的地址，
 *  「重新加载」要停在哪一页只能由代理告诉我们。端口起不来就退回直连。 */
function usePreviewSource(root: string) {
  const [status, setStatus] = createSignal<DevStatus | null>(null);
  const [base, setBase] = createSignal<string | null>(null);
  let attempt = 0;

  onMount(() => {
    void devStatus(root)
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
    const mine = (attempt += 1);
    if (!url) {
      setBase(null);
      return;
    }
    // 服务器换了端口也复用一个转发端口，只改指向：iframe 不用重建
    void previewProxy(url)
      .then((proxy) => {
        if (mine === attempt) setBase(proxy);
      })
      .catch(() => {
        if (mine === attempt) setBase(url);
      });
  });

  return { status, base };
}

export function DevPreview(props: { root: string }) {
  const { status, base } = usePreviewSource(props.root);
  const [blocked, setBlocked] = createSignal(false);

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
        <div class="empty-state empty-state--panel">
          <div>{t("preview.notRunning")}</div>
          <Button size="sm" onClick={() => openVirtual("console", props.root)}>
            {t("console.open")}
          </Button>
        </div>
      }
    >
      {(url) => (
        <Show when={blocked()} fallback={<FrameView base={base()} upstream={url()} />}>
          <div class="empty-state empty-state--panel">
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
