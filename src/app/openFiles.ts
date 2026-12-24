import { open } from "@tauri-apps/plugin-dialog";
import { errorText } from "../notes/errors";
import { t } from "../i18n";
import { isDesktop } from "../ipc";
import { MARKDOWN_FILTER, loadDocument } from "./document";
import { enterRoute } from "./modes/state";
import { currentMode, openDoc, sessions } from "./modes/store";
import { parentOf } from "./paths";
import { historyOf, recordWorkspace } from "./workspaces";
import { showToast } from "./store";
import { ignoreTalcDir } from "./vaultIgnore";

/** 打开文件的两条入口：通用（按当前模式开标签）与简单模式（按文件打开）。
 *
 *  拆成独立模块是为了让 `document.ts` 只管保存与换根；这里只做"选文件 → 读 →
 *  进会话"，两边的错误提示与历史记录口径一致。 */

/** 简单模式只开文件：这一篇的父目录只作相对图片解析的基准，随后交给 `openDoc`
 *  追加标签（已打开就切过去）。不换根、不清标签——简单模式的单位是文件，不是文件夹。
 *  历史里记的是这一篇，而不是它所在的文件夹。 */
export async function openSimpleFile(path: string): Promise<void> {
  enterRoute("simple");
  try {
    const dir = parentOf(path);
    ignoreTalcDir(dir);
    const content = await loadDocument(path, dir);
    openDoc(path, content);
    recordWorkspace("simple", path, {
      lastDoc: path,
      tabs: sessions.simple.tabs.length,
    });
    showToast(t("toast.opened"));
  } catch (error) {
    showToast(t("toast.openFailed", { reason: errorText(error) }));
  }
}

export async function openFile(): Promise<void> {
  const id = currentMode();
  if (!id) return;
  if (!isDesktop) {
    showToast(t("toast.noFs"));
    return;
  }
  // 多选：一次可以开多个标签
  const picked = await open({ multiple: true, directory: false, filters: [MARKDOWN_FILTER] });
  const paths = typeof picked === "string" ? [picked] : Array.isArray(picked) ? picked : [];
  if (paths.length === 0) return;

  try {
    // 简单模式按文件打开：每篇按自己的父目录解析资源，已有标签一个都不动
    const simple = id === "simple";
    // 多选时并发读：一次系统调用一次往返，串行读十篇就是十次等待
    const contents = await Promise.all(
      paths.map((path) => loadDocument(path, simple ? parentOf(path) : undefined)),
    );
    paths.forEach((path, index) => {
      openDoc(path, contents[index]);
    });
    const last = paths[paths.length - 1];
    recordWorkspace(id, historyOf(id, sessions[id].root, last), {
      lastDoc: sessions[id].docPath ?? last,
      tabs: sessions[id].tabs.length,
    });
    showToast(t("toast.opened"));
  } catch (error) {
    showToast(t("toast.openFailed", { reason: errorText(error) }));
  }
}
