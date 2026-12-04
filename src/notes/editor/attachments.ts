import { EditorView } from "@codemirror/view";
import { showToast } from "../../app/store";
import { t } from "../../i18n";
import { saveAttachmentFile } from "../fs";
import { bumpFs } from "../store/status";
import { workspace } from "../store/workspace";

/** 图片文件 → base64（带 data: 前缀，Rust 侧会自己剥掉）。 */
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

/** 一张一张落盘再插入：并发写同一个目录没必要，而且顺序乱掉的话正文里
 *  图片的先后顺序和用户粘贴的顺序就对不上了。 */
async function insertImages(view: EditorView, files: File[]): Promise<void> {
  const root = workspace.vault;
  if (!root) return;

  for (const file of files) {
    try {
      const data = await readAsDataUrl(file);
      const name = file.name || `image-${Date.now()}.png`;
      const rel = await saveAttachmentFile(root, name, data);
      // 示例库没有磁盘，直接嵌 data URL；桌面端写进 assets/ 并留一个 wiki 嵌入
      const snippet = rel.startsWith("data:") ? `![](${rel})` : `![[${rel}]]`;
      view.dispatch(view.state.replaceSelection(snippet));
    } catch (error) {
      const code = (error as { code?: string }).code ?? "unknown";
      showToast(t("notes.toast.attachFailed", { code }));
      return;
    }
  }

  bumpFs();
}

/** 粘贴 / 拖入图片：写进 `assets/`，正文里留 `![[assets/xxx.png]]`。 */
export const attachmentDrop = EditorView.domEventHandlers({
  paste(event, view) {
    const files = imageFiles(event.clipboardData?.files);
    if (files.length === 0) return false;
    event.preventDefault();
    void insertImages(view, files);
    return true;
  },
  drop(event, view) {
    const files = imageFiles(event.dataTransfer?.files);
    if (files.length === 0) return false;
    event.preventDefault();
    // 落在光标处而不是文末：用户拖到哪儿就插到哪儿
    const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (pos !== null) view.dispatch({ selection: { anchor: pos } });
    void insertImages(view, files);
    return true;
  },
});
