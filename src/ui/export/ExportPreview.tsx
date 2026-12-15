import { Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js";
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

/** 最近几份预览 HTML：来回切格式/主题时直接复用，不必再走一次 IPC。 */
const HTML_CACHE = new Map<string, string>();
const HTML_LIMIT = 4;

function cachedHtml(key: string): string | null {
  const hit = HTML_CACHE.get(key);
  if (hit === undefined) return null;
  HTML_CACHE.delete(key);
  HTML_CACHE.set(key, hit);
  return hit;
}

function rememberHtml(key: string, html: string): void {
  if (HTML_CACHE.size >= HTML_LIMIT) {
    const oldest = HTML_CACHE.keys().next().value;
    if (oldest !== undefined) HTML_CACHE.delete(oldest);
  }
  HTML_CACHE.set(key, html);
}

function textStamp(text: string): string {
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) | 0;
  }
  return `${text.length}:${hash}`;
}

/** 只有影响正文 HTML 的选项才重新请求；纸张/页边距/页码只改前端分页。 */
function previewKey(props: PreviewProps, stamp: string): string {
  const o = props.options;
  const kind = props.format === "html" ? "html" : props.format === "md" ? "md" : "page";
  const theme = kind === "html" ? o.theme : "print";
  return [
    kind,
    props.target.path,
    stamp,
    theme,
    o.scale,
    o.lineHeight,
    o.imageWidth,
    o.toc,
    o.highlightCode,
  ].join("|");
}

async function assetsFor(props: PreviewProps, cache: AssetCache | null): Promise<AssetCache> {
  const dark = props.format === "html" && props.options.theme === "dark";
  const key = `${props.target.path}|${textStamp(props.target.text)}|${dark}|${props.options.highlightCode}`;
  if (cache?.key === key) return cache;
  const assets = await collectAssets(props.target.text, {
    dark,
    needPng: false,
    needImages: true,
    highlight: props.options.highlightCode,
  });
  return { key, assets };
}

interface PreviewResult {
  html: string;
  cache: AssetCache;
}

async function requestPreview(
  snapshot: PreviewProps,
  cache: AssetCache | null,
): Promise<PreviewResult> {
  const nextCache = await assetsFor(snapshot, cache);
  const html = await previewExport({
    path: snapshot.target.path,
    root: snapshot.target.root,
    text: snapshot.target.text,
    format: snapshot.format,
    options: snapshot.options,
    assets: nextCache.assets,
  });
  return { html, cache: nextCache };
}

/** 请求后端渲染预览 HTML；选项变化后防抖，HTML 与资产都按 key 缓存。 */
function usePreviewData(props: PreviewProps) {
  const [html, setHtml] = createSignal("");
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  let cache: AssetCache | null = null;
  const stamp = createMemo(() => textStamp(props.target.text));
  const key = createMemo(() => previewKey(props, stamp()));
  const format = createMemo(() => props.format);

  createEffect(() => {
    const requestKey = key();
    const fmt = format();
    if (fmt === "md") {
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
    const hit = cachedHtml(requestKey);
    if (hit !== null) {
      setHtml(hit);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const snapshot: PreviewProps = {
          target: props.target,
          format: props.format,
          options: props.options,
        };
        const result = await requestPreview(snapshot, cache);
        if (cancelled) return;
        cache = result.cache;
        rememberHtml(requestKey, result.html);
        setHtml(result.html);
        setError(null);
      } catch {
        if (cancelled) return;
        setHtml("");
        setError(t("export.preview.failed"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 220);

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
    if (!host || !text || format === "md") return;
    const mode = format === "html" ? "html" : "page";
    const pageNumbers = format === "docx" ? props.options.pageNumbers : false;
    const paper = mode === "page" ? props.options.paper : "a4";
    const marginMm = mode === "page" ? props.options.marginMm : 0;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    // 让点击/切选项先画完一帧，再开始解析与分页；连续切换时上一帧直接取消
    const frame = requestAnimationFrame(() => {
      if (disposed || !host) return;
      cleanup = mountPreview(host, text, { mode, pageNumbers, paper, marginMm });
    });
    onCleanup(() => {
      disposed = true;
      cancelAnimationFrame(frame);
      cleanup?.();
    });
  });

  return (
    <div class="is-export-preview">
      <div class="is-export-preview__host" ref={host} />
      <Show when={props.format === "md"}>
        <pre class="is-export-source">{props.target.text}</pre>
      </Show>
      <Show when={loading()}>
        <div class="is-export-status">{t("export.preview.loading")}</div>
      </Show>
      <Show when={error()}>
        {(message) => <div class="is-export-status is-error">{message()}</div>}
      </Show>
    </div>
  );
}
