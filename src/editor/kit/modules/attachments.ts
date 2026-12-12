import { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { showToast } from "../../../app/store";
import { t } from "../../../i18n";
import type { AssetTarget } from "../../imageMarkdown";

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
   *  没给、或抛错时回退到 `save`——老壳与老 WebView 仍然能落盘。 */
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

/** 一张一张落盘再插入：并发写同一个目录没必要，
 *  而且顺序乱掉的话正文里图片的先后就和用户粘贴的顺序对不上了。 */
async function insertImages(view: EditorView, files: File[], sink: AttachmentSink): Promise<void> {
  if (!sink.root()) return;

  try {
    const target = await sink.target();
    for (const file of files) {
      const name = file.name || `image-${Date.now()}.png`;
      const rel = await persist(file, name, target.dir, sink);
      view.dispatch(view.state.replaceSelection(sink.link(rel, target)));
    }
  } catch (error) {
    const code = (error as { code?: string }).code ?? "unknown";
    showToast(t("editor.attachFailed", { code }));
    return;
  }

  sink.done?.();
}

/** 先走直通路径，失败再退回 base64。
 *
 *  8MB 的图片走 base64 要先变成 10.7MB 的字符串、再序列化进 JSON，
 *  同一张图在内存里同时存在三份。直通路径把这段全省掉。
 *  回退只在直通失败时发生：两条路写出的结果一样，重试是安全的。 */
async function persist(
  file: File,
  name: string,
  dir: string,
  sink: AttachmentSink,
): Promise<string> {
  if (sink.saveBytes) {
    try {
      return await sink.saveBytes(name, new Uint8Array(await file.arrayBuffer()), dir);
    } catch {
      // 旧壳没有 raw 命令、或 WebView 不支持 ArrayBuffer 载荷：退回 base64
    }
  }
  return sink.save(name, await readAsDataUrl(file), dir);
}

/** 粘贴 / 拖入图片。博客与笔记共用，落盘位置与正文写法由 `sink` 决定。 */
export function attachments(sink: AttachmentSink): Extension {
  return EditorView.domEventHandlers({
    paste(event, view) {
      const files = imageFiles(event.clipboardData?.files);
      if (files.length === 0) return false;
      event.preventDefault();
      void insertImages(view, files, sink);
      return true;
    },
    drop(event, view) {
      const files = imageFiles(event.dataTransfer?.files);
      if (files.length === 0) return false;
      event.preventDefault();
      // 落在光标处而不是文末：用户拖到哪儿就插到哪儿
      const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (pos !== null) view.dispatch({ selection: { anchor: pos } });
      void insertImages(view, files, sink);
      return true;
    },
  });
}
