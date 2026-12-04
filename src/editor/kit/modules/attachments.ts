import { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { showToast } from "../../../app/store";
import { t } from "../../../i18n";

/** 附件落盘的出口。博客写进仓库的 assets/，笔记写进 vault 的 assets/，
 *  示例库退回 data URL——三种情况只在这里分叉。 */
export interface AttachmentSink {
  /** 当前库根；为空表示还没有打开任何库 */
  root: () => string | null;
  /** 返回正文里该引用的路径（或 data URL） */
  save: (name: string, dataUrl: string) => Promise<string>;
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

  for (const file of files) {
    try {
      const data = await readAsDataUrl(file);
      const name = file.name || `image-${Date.now()}.png`;
      const rel = await sink.save(name, data);
      // 示例库没有磁盘，直接嵌 data URL；真库写进 assets/ 并留一个 wiki 嵌入
      view.dispatch(
        view.state.replaceSelection(rel.startsWith("data:") ? `![](${rel})` : `![[${rel}]]`),
      );
    } catch (error) {
      const code = (error as { code?: string }).code ?? "unknown";
      showToast(t("editor.attachFailed", { code }));
      return;
    }
  }

  sink.done?.();
}

/** 粘贴 / 拖入图片。博客与笔记共用，落盘位置由 `sink` 决定。 */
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
