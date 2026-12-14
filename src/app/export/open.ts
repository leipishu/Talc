import { t } from "../../i18n";
import { readDocument } from "../../ipc";
import { showToast } from "../store";
import { currentMode, sessionOf } from "../modes";
import { openExport } from "./state";
import { openTargetOf } from "./target";

/** 侧栏右键的导出：已打开就导出缓冲，没打开就读盘。
 *
 *  与"只导出已打开文件"并不冲突——右键的对象本来就是那个文件，读盘只是把
 *  它的当前内容取出来。顶栏按钮与标签菜单仍然只认已打开的缓冲。 */
export async function openExportForPath(path: string): Promise<void> {
  const mode = currentMode();
  if (!mode) return;

  const open = openTargetOf(path);
  if (open) {
    openExport(open);
    return;
  }

  try {
    const text = await readDocument(path);
    const name = path.split(/[\\/]/).pop() ?? path;
    openExport({
      path,
      text,
      root: sessionOf(mode).root,
      title: name.replace(/\.mdx?$/i, ""),
    });
  } catch {
    showToast(t("export.readFailed"));
  }
}
