import { Show, createEffect, createSignal, onCleanup } from "solid-js";
import { collectAssets } from "../../app/export/assets";
import { mountPreview } from "../../app/export/preview";
import type { FormatId } from "../../app/export/run";
import type { ExportTarget } from "../../app/export/target";
import { t } from "../../i18n";
import { isDesktop } from "../../ipc";
import { previewExport, type ExportOptions, type RenderedAsset } from "../../ipc/export";

interface PreviewProps {
  target: ExportTarget;
  format: FormatId;
  options: ExportOptions;
}

interface AssetCache {
  key: string;
  assets: RenderedAsset[];
}

async function assetsFor(props: PreviewProps, cache: AssetCache | null): Promise<AssetCache> {
  const dark = props.format === "html" && props.options.theme === "dark";
  const key = `${props.target.path}|${props.target.text.length}|${dark}|${props.options.highlightCode}`;
  if (cache?.key === key) return cache;
  const assets = await collectAssets(props.target.text, {
    dark,
    needPng: false,
    needImages: true,
    highlight: props.options.highlightCode,
  });
  return { key, assets };
}

/** 请求后端渲染预览 HTML；选项变化后防抖，资产按主题/高亮开关缓存。 */
function usePreviewData(props: PreviewProps) {
  const [html, setHtml] = createSignal("");
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  let cache: AssetCache | null = null;

  createEffect(() => {
    const format = props.format;
    const options = props.options;
    const target = props.target;
    if (format === "md") {
      setHtml("");
      setError(null);
      setLoading(false);
      return;
    }
    if (!isDesktop) {
      setHtml("");
      setError(t("export.desktopOnly"));
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        cache = await assetsFor({ target, format, options }, cache);
        const next = await previewExport({
          path: target.path,
          root: target.root,
          text: target.text,
          format,
          options,
          assets: cache.assets,
        });
        if (cancelled) return;
        setHtml(next);
        setError(null);
      } catch {
        if (cancelled) return;
        setHtml("");
        setError(t("export.preview.failed"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 200);

    onCleanup(() => {
      cancelled = true;
      window.clearTimeout(timer);
    });
  });

  return { html, loading, error };
}

/** 左侧实时预览：格式 / 选项一变就重新收集资产并请求后端渲染。 */
export function ExportPreview(props: PreviewProps) {
  const { html, loading, error } = usePreviewData(props);
  let host: HTMLDivElement | undefined;

  createEffect(() => {
    const text = html();
    const format = props.format;
    const options = props.options;
    if (!host || !text || format === "md") return;
    const dispose = mountPreview(host, text, {
      mode: format === "html" ? "html" : "page",
      pageNumbers: format === "docx" && options.pageNumbers,
      paper: options.paper,
      marginMm: options.marginMm,
    });
    onCleanup(dispose);
  });

  return (
    <div class="is-export-preview">
      <div class="is-export-preview__host" ref={host} />
      <Show when={props.format === "md"}>
        <pre class="is-export-source">{props.target.text}</pre>
      </Show>
      <Show when={loading() && !html()}>
        <div class="is-export-status">{t("export.preview.loading")}</div>
      </Show>
      <Show when={error()}>
        {(message) => <div class="is-export-status is-error">{message()}</div>}
      </Show>
    </div>
  );
}
