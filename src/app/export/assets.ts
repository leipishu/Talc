import { extKindOf } from "../../ext/blockSource";
import { parseScene } from "../../ext/scene";
import { sceneSvg } from "../../ext/sceneSvg";
import { codeSpans } from "./codeSpans";
import { fetchRemoteImage } from "../../ipc/export";
import type { RenderedAsset } from "../../ipc/export";

/** 导出前把图表、代码高亮与远程图片准备好。
 *
 *  Rust 侧不再带 mermaid、SVG 栅格化、语法高亮与 HTTP 客户端：
 *  - 图表在 WebView 里渲染成 SVG，再用 Canvas 栅格化成 PNG 给 Word；
 *  - 代码块用预览同一份 highlight.js 算成逐行色块；
 *  - 远程图片由 Rust 侧用系统 curl 取字节，Word/PDF/单文件 HTML 才能内嵌。
 *  按「种类 + 原文」配对，不引入哈希：两边各算一次哈希，等于白送一个
 *  "导出的图和预览里的图对不上"的机会。 */

export interface ExtBlock {
  kind: "mermaid" | "canvas";
  source: string;
}

interface Fence {
  lang: string;
  body: string;
}

export interface CollectOptions {
  dark: boolean;
  /** 只有 DOCX 需要 PNG；HTML/PDF 只用 SVG。 */
  needPng: boolean;
  /** 只有内嵌图片的 HTML 需要远程图字节。 */
  needImages: boolean;
  /** 代码块是否做语法高亮；关掉后 HTML / Word 走纯文本代码。 */
  highlight: boolean;
}

/** 扫出正文里的所有围栏（图表 + 代码块）。 */
function scanFences(text: string): Fence[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: Fence[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? "";
    const open = /^\s{0,3}(`{3,}|~{3,})\s*(\S*)/.exec(line);
    if (!open) {
      index += 1;
      continue;
    }
    const fence = open[1] ?? "```";
    const marker = fence[0] ?? "`";
    const lang = (open[2] ?? "").toLowerCase();
    const body: string[] = [];
    let at = index + 1;
    for (; at < lines.length; at += 1) {
      const candidate = lines[at] ?? "";
      if (new RegExp(`^\\s{0,3}${marker}{${fence.length},}\\s*$`).test(candidate)) break;
      body.push(candidate);
    }
    out.push({ lang, body: body.join("\n").replace(/\s+$/, "") });
    index = at + 1;
  }

  return out;
}

/** 扫出正文里的图表围栏。与 `ext/blockSource.ts` 认的语言集合一致。 */
export function scanBlocks(text: string): ExtBlock[] {
  const out: ExtBlock[] = [];
  for (const fence of scanFences(text)) {
    const kind = extKindOf(fence.lang);
    if (kind === "mermaid" || kind === "canvas") {
      out.push({ kind, source: fence.body });
    }
  }
  return out;
}

function svgAttr(tag: string, name: string): number | null {
  const match = new RegExp(`(?:^|\\s)${name}\\s*=\\s*["']([0-9.]+)(?:px)?["']`, "i").exec(tag);
  const value = match ? Number(match[1]) : Number.NaN;
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** 从 SVG 的 width/height 或 viewBox 推出像素尺寸。 */
function svgSize(svg: string): { width: number; height: number } | null {
  const tag = /<svg\b[^>]*>/i.exec(svg)?.[0] ?? "";
  const viewBox = /viewBox\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
  if (viewBox) {
    const parts = viewBox
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const width = parts[2];
    const height = parts[3];
    if (
      parts.length === 4 &&
      width !== undefined &&
      height !== undefined &&
      width > 0 &&
      height > 0
    ) {
      return { width, height };
    }
  }
  const width = svgAttr(tag, "width");
  const height = svgAttr(tag, "height");
  return width !== null && height !== null ? { width, height } : null;
}

const PNG_CACHE = new Map<string, string | null>();
const PNG_LIMIT = 16;

/** 用 Canvas 把 SVG 栅格化成 PNG base64。失败返回 null，让 Rust 降级。 */
async function svgToPng(svg: string): Promise<string | null> {
  if (PNG_CACHE.has(svg)) return PNG_CACHE.get(svg) ?? null;
  const result = await rasterizeSvg(svg);
  if (PNG_CACHE.size >= PNG_LIMIT) {
    const oldest = PNG_CACHE.keys().next().value;
    if (oldest !== undefined) PNG_CACHE.delete(oldest);
  }
  PNG_CACHE.set(svg, result);
  return result;
}

async function rasterizeSvg(svg: string): Promise<string | null> {
  const size = svgSize(svg);
  if (!size) return null;
  const scale = 2;
  const max = 4096;
  const ratio = Math.min(1, max / (Math.max(size.width, size.height) * scale));
  const width = Math.max(1, Math.round(size.width * scale * ratio));
  const height = Math.max(1, Math.round(size.height * scale * ratio));
  try {
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("svg image load failed"));
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(image, 0, 0, width, height);
    return canvas.toDataURL("image/png").split(",")[1] ?? null;
  } catch {
    return null;
  }
}

/** 扫出正文里会用到远程图片的 URL。 */
function remoteImages(text: string): string[] {
  const urls = new Set<string>();
  const add = (value: string): void => {
    const url = value.trim();
    if (/^https?:\/\//i.test(url)) urls.add(url);
  };
  for (const match of text.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)>?/g)) add(match[1] ?? "");
  for (const match of text.matchAll(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) {
    add(match[1] ?? "");
  }
  // 引用式图片：先收定义，再只取被 `![...][label]` 用到的 URL。
  const defs = new Map<string, string>();
  for (const match of text.matchAll(/^\s*\[([^\]]+)\]:\s*<?(\S+?)>?(?:\s|$)/gm)) {
    defs.set((match[1] ?? "").trim().toLowerCase(), match[2] ?? "");
  }
  for (const match of text.matchAll(/!\[[^\]]*\]\[([^\]]*)\]/g)) {
    const key = (match[1] ?? "").trim().toLowerCase();
    if (key && defs.has(key)) add(defs.get(key) ?? "");
  }
  return [...urls];
}

function emptyAsset(kind: string, source: string): RenderedAsset {
  return { kind, source, svg: null, png: null, spans: null, bytes: null };
}

interface DiagramCache {
  svg: string | null;
  png: string | null;
}

const DIAGRAM_CACHE = new Map<string, DiagramCache | null>();
const DIAGRAM_LIMIT = 24;

async function renderDiagram(
  kind: "mermaid" | "canvas",
  body: string,
  options: CollectOptions,
): Promise<DiagramCache | null> {
  const key = `${kind}\u0000${options.dark ? "d" : "l"}\u0000${options.needPng ? "p" : "s"}\u0000${body}`;
  if (DIAGRAM_CACHE.has(key)) return DIAGRAM_CACHE.get(key) ?? null;
  let value: DiagramCache | null = null;
  if (kind === "canvas") {
    const scene = parseScene(body);
    if (scene) {
      const svg = sceneSvg(scene, { standalone: true });
      value = { svg, png: options.needPng ? await svgToPng(svg) : null };
    }
  } else {
    try {
      // 动态取：静态 import 会把 Mermaid 整包（约 2MB）挂进导出模块的静态依赖图，
      // 再经共享模块被编辑器首屏连带加载；导出时才真正需要它。
      const { renderMermaidStatic } = await import("../../ext/mermaid");
      const svg = await renderMermaidStatic(body, options.dark);
      value = { svg, png: options.needPng ? await svgToPng(svg) : null };
    } catch {
      // 语法错误：不塞资产，Rust 那边会按代码块导出并给一条告警
      value = null;
    }
  }
  if (DIAGRAM_CACHE.size >= DIAGRAM_LIMIT) {
    const oldest = DIAGRAM_CACHE.keys().next().value;
    if (oldest !== undefined) DIAGRAM_CACHE.delete(oldest);
  }
  DIAGRAM_CACHE.set(key, value);
  return value;
}

async function diagramAsset(
  kind: "mermaid" | "canvas",
  body: string,
  options: CollectOptions,
): Promise<RenderedAsset | null> {
  const value = await renderDiagram(kind, body, options);
  if (!value) return null;
  return { ...emptyAsset(kind, body), svg: value.svg, png: value.png };
}

function codeAsset(lang: string, body: string, dark: boolean): RenderedAsset | null {
  const spans = codeSpans(lang, body, dark);
  return spans ? { ...emptyAsset(`code:${lang}`, body), spans } : null;
}

function decodeText(encoded: string): string | null {
  try {
    const binary = atob(encoded);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

/** 远程图片：原样保留字节给 HTML/PDF；Word 只吃位图，SVG（比如 shields.io 徽章）
 *  在这里顺手栅格化成 PNG，随 `png` 字段一起交给后端。 */
async function imageAsset(url: string, options: CollectOptions): Promise<RenderedAsset | null> {
  try {
    const bytes = await fetchRemoteImage(url);
    const asset: RenderedAsset = { ...emptyAsset("image", url), bytes };
    if (options.needPng) {
      const text = decodeText(bytes);
      if (text && /<svg[\s>]/i.test(text.slice(0, 4096))) {
        const png = await svgToPng(text);
        if (png) asset.png = png;
      }
    }
    return asset;
  } catch {
    // 单张失败不阻塞整次导出，后端会按缺失降级
    return null;
  }
}

async function imageAssets(text: string, options: CollectOptions): Promise<RenderedAsset[]> {
  const out: RenderedAsset[] = [];
  for (const url of remoteImages(text)) {
    const asset = await imageAsset(url, options);
    if (asset) out.push(asset);
  }
  return out;
}

/** 逐个渲染/高亮/下载。单个失败不该让整次导出失败——留给 Rust 降级。 */
export async function collectAssets(
  text: string,
  options: CollectOptions,
): Promise<RenderedAsset[]> {
  const assets: RenderedAsset[] = [];
  const seen = new Set<string>();

  for (const fence of scanFences(text)) {
    const kind = extKindOf(fence.lang);
    const key = `${kind ?? `code:${fence.lang}`}\u0000${fence.body}`;
    if (seen.has(key)) continue;
    if (kind === "mermaid" || kind === "canvas") {
      seen.add(key);
      const asset = await diagramAsset(kind, fence.body, options);
      if (asset) assets.push(asset);
    } else if (kind !== "math" && fence.lang && options.highlight) {
      seen.add(key);
      const asset = codeAsset(fence.lang, fence.body, options.dark);
      if (asset) assets.push(asset);
    }
  }

  if (options.needImages) assets.push(...(await imageAssets(text, options)));
  return assets;
}
