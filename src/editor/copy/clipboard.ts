import { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { settings, type CopyFormat } from "../../app/settings";
import { renderLabels } from "../../i18n/callouts";
import { isDesktop } from "../../ipc/desktop";
import { assetPathOf, isRemote, resolveAsset } from "../assets";
import { containerEnabledFacet, previewLevelFacet } from "../marks";
import { notePathReader } from "../notePath";
import { convertSelection } from "./convert";
import { wordDocument } from "./html";

export interface CopyPayload {
  text: string;
  /** 富文本格式才带：Word 等富文本编辑器读 text/html */
  html?: string;
}

/** 复制格式只在直观模式生效；源码 / 混合模式保留原始 Markdown。 */
export function copyFormatOf(view: EditorView): CopyFormat {
  if (view.state.facet(previewLevelFacet) !== "wysiwyg") return "markdown";
  return settings().editor.copyFormat;
}

/** 选区范围；没有选区时按 CodeMirror 的行级口径取光标所在行。 */
function selectionRanges(view: EditorView): { from: number; to: number }[] {
  const selected = view.state.selection.ranges.filter((range) => !range.empty);
  if (selected.length > 0) return selected.map((range) => ({ from: range.from, to: range.to }));
  const ranges: { from: number; to: number }[] = [];
  let upto = -1;
  for (const range of view.state.selection.ranges) {
    const line = view.state.doc.lineAt(range.from);
    if (line.number <= upto) continue;
    upto = line.number;
    ranges.push({ from: line.from, to: Math.min(view.state.doc.length, line.to + 1) });
  }
  return ranges;
}

/** 桌面端把本地图片换成 file:/// 地址：Word 读不到应用的 asset 协议，
 *  但可以按本地文件路径取图。浏览器模式没有磁盘路径，仍走资源解析。 */
function imageResolver(base: string): (src: string) => string {
  return (src) => {
    if (!isDesktop || isRemote(src)) return resolveAsset(src, { base });
    const path = assetPathOf(src, { base });
    if (!path) return resolveAsset(src, { base });
    const normalized = path.replace(/\\/g, "/");
    if (/^[a-zA-Z]:\//.test(normalized)) return `file:///${encodeURI(normalized)}`;
    if (normalized.startsWith("/")) return `file://${encodeURI(normalized)}`;
    return resolveAsset(src, { base });
  };
}

/** 当前选区对应的剪贴板载荷。直观模式下按设置生成纯文本 / 富文本，
 *  其余情况（源码、混合、Markdown 档）就是原文切片。 */
export function selectionPayload(view: EditorView): CopyPayload | null {
  const ranges = selectionRanges(view);
  if (ranges.length === 0) return null;
  const format = copyFormatOf(view);
  if (format === "markdown") {
    return { text: ranges.map((range) => view.state.sliceDoc(range.from, range.to)).join("\n") };
  }
  const labels = renderLabels();
  const containers = view.state.facet(containerEnabledFacet);
  const resolveImage = imageResolver(view.state.facet(notePathReader)());
  const parts = ranges.map((range) =>
    convertSelection(view.state, range.from, range.to, { labels, resolveImage, containers }),
  );
  const text = parts.map((part) => part.plain).join("\n\n");
  if (format === "plain") return { text };
  return { text, html: wordDocument(parts.map((part) => part.fragment).join("")) };
}

function inTable(event: Event): boolean {
  const target = event.target;
  return target instanceof Element && target.closest(".cm-table") !== null;
}

function handleClipboard(event: ClipboardEvent, view: EditorView, cut: boolean): boolean {
  if (copyFormatOf(view) === "markdown") return false;
  if (inTable(event) || !event.clipboardData) return false;
  const payload = selectionPayload(view);
  if (!payload) return false;
  event.clipboardData.setData("text/plain", payload.text);
  if (payload.html) event.clipboardData.setData("text/html", payload.html);
  event.preventDefault();
  if (cut) {
    const selected = view.state.selection.ranges.some((range) => !range.empty);
    view.dispatch(
      selected
        ? { ...view.state.replaceSelection(""), userEvent: "delete.cut" }
        : { changes: selectionRanges(view), userEvent: "delete.cut" },
    );
  }
  return true;
}

/** 拦截直观模式下的 Ctrl+C / Ctrl+X：同步写 clipboardData，不依赖异步剪贴板权限。 */
export function copyExtension(): Extension {
  return EditorView.domEventHandlers({
    copy: (event, view) => handleClipboard(event, view, false),
    cut: (event, view) => handleClipboard(event, view, true),
  });
}

async function writeRich(payload: CopyPayload): Promise<boolean> {
  if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) return false;
  try {
    const html = new Blob([payload.html ?? ""], { type: "text/html" });
    const text = new Blob([payload.text], { type: "text/plain" });
    await navigator.clipboard.write([new ClipboardItem({ "text/html": html, "text/plain": text })]);
    return true;
  } catch {
    return false;
  }
}

/** 旧式兜底：在隐藏 contenteditable 里触发一次 copy 事件，同步写入两种格式。 */
function legacyCopy(payload: CopyPayload): boolean {
  if (typeof document === "undefined") return false;
  const selection = window.getSelection();
  const saved = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null;
  const holder = document.createElement("div");
  holder.contentEditable = "true";
  holder.textContent = payload.text;
  holder.style.cssText = "position:fixed;left:-9999px;top:0;white-space:pre-wrap;";
  document.body.appendChild(holder);
  const range = document.createRange();
  range.selectNodeContents(holder);
  selection?.removeAllRanges();
  selection?.addRange(range);
  const onCopy = (event: ClipboardEvent): void => {
    event.clipboardData?.setData("text/plain", payload.text);
    if (payload.html) event.clipboardData?.setData("text/html", payload.html);
    event.preventDefault();
  };
  document.addEventListener("copy", onCopy, true);
  let ok: boolean;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  document.removeEventListener("copy", onCopy, true);
  holder.remove();
  if (selection && saved) {
    selection.removeAllRanges();
    selection.addRange(saved);
  }
  return ok;
}

/** 写入剪贴板：富文本优先用 ClipboardItem 同时写 HTML 与纯文本，失败逐级降级。 */
export async function writePayload(payload: CopyPayload): Promise<void> {
  if (payload.html) {
    if (await writeRich(payload)) return;
    if (legacyCopy(payload)) return;
  }
  try {
    await navigator.clipboard.writeText(payload.text);
  } catch {
    // 剪贴板不可用时静默失败，不打断写作
  }
}
