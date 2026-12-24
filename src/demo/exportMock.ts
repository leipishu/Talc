import MarkdownIt from "markdown-it";
import hljs from "../preview/hljs";
import type { CommandHandler } from "./types";
import { str } from "./types";
import { parseFront } from "./markdown";
import { findImage } from "./assets";
import type { ExportOptions, ExportReport, RenderedAsset } from "../ipc/export";

function inlineLocalImages(html: string): string {
  return html.replace(
    /(<img\b[^>]*?\bsrc=")([^"]+)(")/g,
    (full, head: string, src: string, tail: string) => {
      const found = findImage(src);
      return found ? `${head}${found.url}${tail}` : full;
    },
  );
}

function triggerDownload(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function assetSvgFor(code: string, assets: RenderedAsset[]): string | null {
  const hit = assets.find(
    (a) => (a.kind === "mermaid" || a.kind === "canvas") && a.source.trim() === code.trim(),
  );
  return hit?.svg ?? null;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function replaceMathWithReadableBlocks(html: string): string {
  return html
    .replace(
      /\$\$([\s\S]+?)\$\$/g,
      (_m, tex: string) => `<div class="math-card"><code>${escapeHtml(tex.trim())}</code></div>`,
    )
    .replace(
      /\$([^$\n]+)\$/g,
      (_m, tex: string) => `<code class="math-inline">${escapeHtml(tex.trim())}</code>`,
    );
}

function renderBodyHtml(text: string, assets: RenderedAsset[], options: ExportOptions): string {
  const md = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: true,
    highlight(code, lang) {
      if (lang && hljs.getLanguage(lang)) {
        try {
          return hljs.highlight(code, { language: lang }).value;
        } catch {
          // fall through to escaped plain block
        }
      }
      return "";
    },
  });
  const defaultFence = md.renderer.rules.fence?.bind(md.renderer.rules);
  md.renderer.rules.fence = (tokens, idx, opts, env, self) => {
    const token = tokens[idx];
    const lang = (token?.info ?? "").trim().split(/\s+/)[0] ?? "";
    const body = token?.content ?? "";
    if (lang === "mermaid" || lang === "canvas") {
      const svg = assetSvgFor(body, assets);
      if (svg) return `<figure>${svg}</figure>`;
    }
    return defaultFence
      ? defaultFence(tokens, idx, opts, env, self)
      : `<pre><code>${body}</code></pre>`;
  };
  const front = parseFront(text);
  const body = front.present ? front.body : text;
  const title = front.fields.title || (body.startsWith("# ") ? "" : "");
  const rendered = inlineLocalImages(replaceMathWithReadableBlocks(md.render(body)));
  const toc = options.toc ? `<p class="toc-note">目录 · 导出时将按章节自动生成</p>` : "";
  return `<div class="doc">${title ? `<h1>${escapeHtml(title)}</h1>` : ""}${toc}${rendered}</div>`;
}

function paletteFor(theme: string): Record<string, string> {
  if (theme === "dark") {
    return {
      paper: "#1b1f1c",
      ink: "#e6eae7",
      strong: "#f5f5f7",
      muted: "#a3aaa5",
      inset: "#272e29",
      stroke: "rgba(255,255,255,0.14)",
      wash: "#232a25",
      link: "#93b29a",
    };
  }
  return {
    paper: "#ffffff",
    ink: "#2b2e2c",
    strong: "#1b1d1c",
    muted: "#686e6a",
    inset: "#f4f5f2",
    stroke: "rgba(30,40,34,0.13)",
    wash: "#f6f7f5",
    link: "#5e7a66",
  };
}

function wrapDocumentHtml(bodyHtml: string, theme: string, lineHeight: number): string {
  const c = paletteFor(theme);
  const lh = Math.min(2.1, Math.max(1.35, lineHeight * 1.68)).toFixed(2);
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
:root{--paper:${c.paper};--ink:${c.ink};--ink-strong:${c.strong};--muted:${c.muted};--inset:${c.inset};--stroke:${c.stroke};--accent:#5e7a66;--link:${c.link};--code-wash:${c.wash};--body:14px;--code:12px;--line:${lh};--image-width:88%;color-scheme:${theme === "dark" ? "dark" : "light"}}
*{box-sizing:border-box}
body{margin:0;padding:40px 24px 64px;background:var(--paper);color:var(--ink);font-family:"PingFang SC","Microsoft YaHei",-apple-system,system-ui,sans-serif;font-size:var(--body);line-height:var(--line)}
.doc{max-width:820px;margin:0 auto}.doc > *:first-child{margin-top:0}
h1,h2,h3,h4,h5,h6{color:var(--ink-strong);line-height:1.3;margin:1.5em 0 .55em;font-weight:650}
h1{font-size:1.95em;margin-top:0}h2{font-size:1.5em;padding-bottom:.2em;border-bottom:1px solid var(--stroke)}h3{font-size:1.22em}
p{margin:.85em 0}strong{color:var(--ink-strong)}a{color:var(--link);text-decoration:none}
blockquote{margin:1.1em 0;padding:.2em 1em;border-left:3px solid var(--accent);color:var(--muted)}blockquote p{margin:.3em 0}
ul,ol{margin:.85em 0;padding-left:1.6em}li{margin:.25em 0}
table{border-collapse:collapse;width:100%;margin:1.1em 0;font-size:.92em}th,td{border:1px solid var(--stroke);padding:7px 11px;text-align:left}th{background:var(--inset);color:var(--ink-strong)}
pre{background:var(--code-wash);padding:12px 14px;border-radius:7px;overflow:auto;line-height:1.55;border:1px solid var(--stroke)}
code{font-family:"Cascadia Mono",Consolas,monospace;font-size:.88em;background:var(--inset);padding:1px 5px;border-radius:4px}pre code{background:none;padding:0;font-size:var(--code)}
img{max-width:var(--image-width);height:auto;border-radius:6px;display:block;margin:12px auto}
figure{margin:1.2em 0;text-align:center}figure svg{max-width:100%;height:auto;background:#fff;border-radius:8px}
.math-card{padding:10px 14px;border:1px solid var(--stroke);border-radius:6px;background:var(--inset);margin:.9em 0}.math-card code{background:none}
.math-inline{font-family:Consolas,monospace}
.toc-note{color:var(--muted);font-size:.88em;border:1px dashed var(--stroke);padding:8px 12px;border-radius:6px}
</style></head><body>${bodyHtml}</body></html>`;
}

function toExportOptions(raw: unknown): ExportOptions {
  return (raw && typeof raw === "object" ? raw : {}) as ExportOptions;
}

function buildPreviewHtml(args: {
  text?: unknown;
  assets?: unknown;
  options?: unknown;
  format?: unknown;
}): string {
  const format = str(args.format, "html");
  const options = toExportOptions(args.options);
  const theme = format === "html" ? options.theme : "print";
  const bodyHtml = renderBodyHtml(
    str(args.text),
    Array.isArray(args.assets) ? (args.assets as RenderedAsset[]) : [],
    options,
  );
  return wrapDocumentHtml(bodyHtml, theme, options.lineHeight || 1);
}

export const exportHandlers: Record<string, CommandHandler> = {
  preview_export: (args) =>
    buildPreviewHtml(
      (args.request && typeof args.request === "object" ? args.request : args) as Record<
        string,
        unknown
      >,
    ),
  export_document: (args) => {
    const req = (args.request ?? {}) as Record<string, unknown>;
    const format = str(req.format, "md");
    const options = toExportOptions(req.options);
    const sourcePath = str(req.path) || "导出文档.md";
    const stem = (sourcePath.split(/[\\/]/).pop() ?? "导出文档").replace(/\.[^.]+$/, "");
    const targetRaw = options.target || sourcePath;
    let fileName = targetRaw.split(/[\\/]/).pop() ?? `${stem}.md`;
    let content: string;
    let mime = "text/markdown;charset=utf-8";
    if (format === "md") {
      content = str(req.text);
    } else {
      content = buildPreviewHtml({ ...req, options });
      mime = "text/html;charset=utf-8";
      if (format === "docx" || format === "pdf") fileName = `${stem}-print.html`;
    }
    triggerDownload(fileName, content, mime);
    return {
      path: targetRaw,
      bytes: content.length,
      elapsedMs: 18,
      warnings: [],
    } satisfies ExportReport;
  },
  export_table: (args) => {
    const req = (args.request ?? {}) as { options?: { target?: unknown } };
    const target = str(req.options?.target, "表格.csv");
    return { path: target, bytes: 512, elapsedMs: 8, warnings: [] } satisfies ExportReport;
  },
  fetch_remote_image: () => "",
};
