import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { collectAssets } from "../../app/export/assets";
import type { FormatId } from "../../app/export/run";
import type { ExportTarget } from "../../app/export/target";
import { t } from "../../i18n";
import { isDesktop } from "../../ipc";
import { previewExport, type ExportOptions, type RenderedAsset } from "../../ipc/export";

export interface PreviewProps {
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

/** 只有影响正文 HTML 的选项才重新请求；缩放/行高/图片宽度/纸张/页边距/页码
 *  都在预览端用 CSS 变量与分页处理，不重新渲染 HTML。 */
function previewKey(props: PreviewProps, stamp: string): string {
  const o = props.options;
  const kind = props.format === "html" ? "html" : props.format === "md" ? "md" : "page";
  const theme = kind === "html" ? o.theme : "print";
  return [kind, props.target.path, stamp, theme, o.toc, o.highlightCode].join("|");
}

async function assetsFor(props: PreviewProps, cache: AssetCache | null): Promise<AssetCache> {
  const dark = props.format === "html" && props.options.theme === "dark";
  const key = `${props.target.path}|${textStamp(props.target.text)}|${dark}|${props.options.highlightCode}`;
  if (cache?.key === key) return cache;
  // 预览不需要远程图片字节：HTML 里远程图保留 URL 由 WebView 直接加载，
  // 本地图由 Rust 读盘内嵌；避免每次请求都把大段 base64 在 IPC 上搬来搬去。
  const assets = await collectAssets(props.target.text, {
    dark,
    needPng: false,
    needImages: false,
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
    // 版式相关项用基准值渲染，前端预览再用 CSS 变量覆盖
    options: { ...snapshot.options, scale: 1, lineHeight: 1, imageWidth: 80 },
    assets: nextCache.assets,
  });
  return { html, cache: nextCache };
}

interface Job {
  key: string;
  snapshot: PreviewProps;
}

interface Sink {
  isCurrent: (key: string) => boolean;
  setHtml: (value: string) => void;
  setError: (value: string | null) => void;
  setLoading: (value: boolean) => void;
}

/** 同一时刻只跑一个预览请求；期间到来的新请求只保留最后一次。 */
class PreviewLoader {
  private cache: AssetCache | null = null;
  private running = false;
  private pending: Job | null = null;
  private disposed = false;

  constructor(private readonly sink: Sink) {}

  dispose(): void {
    this.disposed = true;
    this.pending = null;
  }

  cancel(): void {
    this.pending = null;
  }

  private async load(job: Job): Promise<void> {
    const hit = cachedHtml(job.key);
    if (hit !== null) {
      if (this.sink.isCurrent(job.key)) {
        this.sink.setHtml(hit);
        this.sink.setError(null);
      }
      return;
    }
    this.sink.setLoading(true);
    try {
      const result = await requestPreview(job.snapshot, this.cache);
      if (this.disposed) return;
      this.cache = result.cache;
      rememberHtml(job.key, result.html);
      if (this.sink.isCurrent(job.key)) {
        this.sink.setHtml(result.html);
        this.sink.setError(null);
      }
    } catch {
      if (!this.disposed && this.sink.isCurrent(job.key)) {
        this.sink.setHtml("");
        this.sink.setError(t("export.preview.failed"));
      }
    }
  }

  async run(job: Job): Promise<void> {
    this.pending = job;
    if (this.running || this.disposed) return;
    this.running = true;
    try {
      while (this.pending && !this.disposed) {
        const next = this.pending;
        this.pending = null;
        await this.load(next);
      }
    } finally {
      this.running = false;
      if (!this.disposed) this.sink.setLoading(false);
    }
  }
}

/** 请求后端渲染预览 HTML；选项变化后防抖，请求串行且只保留最后一次。 */
export function usePreviewData(props: PreviewProps) {
  const [html, setHtml] = createSignal("");
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const stamp = createMemo(() => textStamp(props.target.text));
  const key = createMemo(() => previewKey(props, stamp()));
  const format = createMemo(() => props.format);
  const loader = new PreviewLoader({
    isCurrent: (value) => value === key(),
    setHtml,
    setError,
    setLoading,
  });

  createEffect(() => {
    const requestKey = key();
    const fmt = format();
    if (fmt === "md" || !isDesktop) {
      loader.cancel();
      setHtml("");
      setError(fmt === "md" ? null : t("export.desktopOnly"));
      setLoading(false);
      return;
    }
    const hit = cachedHtml(requestKey);
    if (hit !== null) {
      loader.cancel();
      setHtml(hit);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const timer = window.setTimeout(() => {
      void loader.run({
        key: requestKey,
        snapshot: { target: props.target, format: props.format, options: props.options },
      });
    }, 220);
    onCleanup(() => window.clearTimeout(timer));
  });

  onCleanup(() => loader.dispose());
  return { html, loading, error };
}
