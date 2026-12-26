import { EditorView, ViewPlugin } from "@codemirror/view";
import type { ViewUpdate } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { showToast } from "../../../app/store";
import { t } from "../../../i18n";
import type { AssetTarget } from "../../imageMarkdown";
import { docKeyReader } from "../../docKey";
import { findTokenRange, makeUploadToken, shouldFallbackToBase64 } from "../../attachmentPlan";

/** 附件落盘的出口。博客写进仓库的静态目录，笔记写进 vault 的附件目录，
 *  示例库退回 data URL——三种情况只在这里分叉。
 *
 *  `link` 决定正文写法：博客是标准 markdown（`![](/images/a.png)`），
 *  笔记是双链嵌入（`![[assets/a.png]]`）。粘贴与插图对话框共用同一套规则，
 *  否则"拖进来的图"和"选进来的图"会写出两种东西。 */
export interface AttachmentSink {
  /** 当前库根；为空表示还没有打开任何库 */
  root: () => string | null;
  /** 落点。每次插入现取：换库、换框架之后前缀会变。 */
  target: () => Promise<AssetTarget>;
  /** 返回相对库根的路径（示例库是 data URL） */
  save: (name: string, dataUrl: string, dir: string) => Promise<string>;
  /** 直通路径：字节直接过 IPC，不经过 base64 与 JSON（见 issue #121）。
   *  仅当命令不存在 / 运行时拒绝原始载荷时回退到 `save`；业务错误直接上抛。 */
  saveBytes?: (name: string, bytes: Uint8Array, dir: string) => Promise<string>;
  /** 相对路径 → 正文写法 */
  link: (rel: string, target: AssetTarget) => string;
  /** 落盘之后刷新文件树之类的后续动作 */
  done?: () => void;
}

/** 图片文件 → data URL（带 `data:` 前缀，写入端自己剥）。 */
function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function imageFiles(list: FileList | null | undefined): File[] {
  return [...(list ?? [])].filter((file) => file.type.startsWith("image/"));
}

/** 视图已切到别的文档时暂存的上传结果：`文档 key → (占位 token → 最终正文)`。 */
const pending = new Map<string, Map<string, string>>();

function docKeyOf(view: EditorView): string {
  return view.state.facet(docKeyReader)();
}

/** 用最终链接替换占位 token；用户已把占位符删掉则返回 false。 */
function replaceToken(view: EditorView, token: string, text: string): boolean {
  const range = findTokenRange(view.state.doc.toString(), token);
  if (!range) return false;
  view.dispatch({
    changes: { from: range.from, to: range.to, insert: text },
    userEvent: "input.paste",
  });
  return true;
}

/** 落盘结果归位：视图仍是发起上传那一篇就直接替换；已切走则记下来等切回。 */
function settle(view: EditorView, key: string, token: string, text: string): void {
  if (docKeyOf(view) === key) {
    replaceToken(view, token, text);
    return;
  }
  const bucket = pending.get(key) ?? new Map<string, string>();
  bucket.set(token, text);
  pending.set(key, bucket);
}

function flushPending(view: EditorView): void {
  const key = docKeyOf(view);
  if (!key) return;
  const bucket = pending.get(key);
  if (!bucket) return;
  pending.delete(key);
  for (const [token, text] of bucket) replaceToken(view, token, text);
}

/** 切回原文档（视图状态被换回）时把后台完成的上传结果落位。 */
const pendingFlush = ViewPlugin.fromClass(
  class {
    constructor(private readonly view: EditorView) {}
    update(update: ViewUpdate): void {
      if (update.startState === update.state) return;
      const view = this.view;
      queueMicrotask(() => flushPending(view));
    }
  },
);

/** 粘贴/拖入瞬间先插入占位 token 并记下发起文档：落盘完成后按 token 原位替换，
 *  期间切标签或继续打字都不会把链接插错位置，也不会写进另一篇文档。 */
function insertImages(
  view: EditorView,
  files: File[],
  range: { from: number; to: number },
  sink: AttachmentSink,
): void {
  if (!sink.root()) return;
  const tokens = files.map(() => makeUploadToken());
  const placeholders = tokens.join("");
  const key = docKeyOf(view);
  view.dispatch({
    changes: { from: range.from, to: range.to, insert: placeholders },
    selection: { anchor: range.from + placeholders.length },
    userEvent: "input.paste",
  });
  void uploadImages(view, files, tokens, key, sink);
}

async function uploadImages(
  view: EditorView,
  files: File[],
  tokens: string[],
  key: string,
  sink: AttachmentSink,
): Promise<void> {
  const done = new Set<string>();
  try {
    const target = await sink.target();
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      const token = tokens[index];
      if (!file || !token) continue;
      const name = file.name || `image-${Date.now()}.png`;
      const rel = await persist(file, name, target.dir, sink);
      settle(view, key, token, sink.link(rel, target));
      done.add(token);
    }
    sink.done?.();
  } catch (error) {
    // 失败：只清理本批尚未替换的占位符，只弹一次错误；已成功的图片链接保留
    for (const token of tokens) {
      if (!done.has(token)) settle(view, key, token, "");
    }
    const code = (error as { code?: string }).code ?? "unknown";
    showToast(t("editor.attachFailed", { code }));
  }
}

/** 先走直通路径，仅旧壳缺命令 / 不支持原始载荷时再退回 base64。
 *
 *  8MB 的图片走 base64 要先变成 10.7MB 的字符串、再序列化进 JSON，
 *  同一张图在内存里同时存在三份。直通路径把这段全省掉；权限不足、磁盘满等
 *  业务错误由 Rust 侧返回带 code 的错误，直接上抛避免重复写盘。 */
async function persist(
  file: File,
  name: string,
  dir: string,
  sink: AttachmentSink,
): Promise<string> {
  if (sink.saveBytes) {
    try {
      return await sink.saveBytes(name, new Uint8Array(await file.arrayBuffer()), dir);
    } catch (error) {
      if (!shouldFallbackToBase64(error)) throw error;
    }
  }
  return sink.save(name, await readAsDataUrl(file), dir);
}

/** 粘贴 / 拖入图片。博客与笔记共用，落盘位置与正文写法由 `sink` 决定。 */
export function attachments(sink: AttachmentSink): Extension {
  return [
    pendingFlush,
    EditorView.domEventHandlers({
      paste(event, view) {
        const files = imageFiles(event.clipboardData?.files);
        if (files.length === 0) return false;
        event.preventDefault();
        const { from, to } = view.state.selection.main;
        insertImages(view, files, { from, to }, sink);
        return true;
      },
      drop(event, view) {
        const files = imageFiles(event.dataTransfer?.files);
        if (files.length === 0) return false;
        event.preventDefault();
        // 落在松手位置而不是文末：用户拖到哪儿就插到哪儿
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
        const range = pos === null ? view.state.selection.main : { from: pos, to: pos };
        insertImages(view, files, range, sink);
        return true;
      },
    }),
  ];
}
