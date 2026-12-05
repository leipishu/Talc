import { t } from "../../i18n";
import { showToast } from "../../app/store";
import { viewOf } from "../editor/cache";
import { codeOf } from "../errors";
import { baseName, createNoteFile, listRoot, readNote } from "../fs";
import { loadInto } from "../io";
import { bumpIndex } from "../index/state";
import { bumpFs } from "../store/status";
import { notesConfig } from "../store/config";
import { markChecklist } from "../onboarding/checklistStore";
import { activeTab } from "../store/tabs";
import { workspace } from "../store/workspace";
import { openDailySetup } from "./setup";
import { formatDate, offsetDate, renderTemplate } from "./template";

/** 日记与模板的入口。
 *
 *  日记文件由这里"读不到就按模板建"，而不是交给 Rust 单独开一条命令：
 *  建文件已经由 `create_note` 负责（会自动补父目录），模板变量又必须在前端算
 *  （`{{title}}` 来自文件名）。两段拼起来才是完整的"打开今日日记"。 */

/** 文件名里不能出现的字符。用户把格式写成 `YYYY/MM/DD` 时不该报错，
 *  而是退化成 `2026-12-05` 这种能落盘的名字。 */
function safeName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, "-").trim();
}

/** 某一天日记的库内相对路径；格式被清空时返回 null。 */
export function dailyRelPath(date: Date): string | null {
  const config = notesConfig();
  // 文件名格式是日期模板（YYYY-MM-DD），不是正文模板：这里直接格式化。
  // 走 renderTemplate 会把 `YYYY-MM-DD` 当成"没有变量"的字面量原样返回，
  // 于是每篇日记都叫 YYYY-MM-DD.md，第二篇还会撞名。
  const name = safeName(formatDate(date, config.dailyFormat || "YYYY-MM-DD"));
  if (!name) return null;
  const dir = config.dailyDir
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "");
  return dir ? `${dir}/${name}.md` : `${name}.md`;
}

function stemOf(path: string): string {
  return baseName(path).replace(/\.(md|markdown|mdx)$/i, "");
}

/** 读模板文件并替换变量。模板读不到就用一句标题兜底——
 *  用户要的是"今天能开始写"，不是一条报错。 */
async function templateText(root: string, title: string, date: Date): Promise<string> {
  const path = notesConfig().dailyTemplate.trim();
  if (!path) return `# ${title}\n\n`;
  try {
    const raw = await readNote(root, path);
    return renderTemplate(raw, { title, date });
  } catch (error) {
    showToast(t("notes.toast.templateMissing", { name: baseName(path), code: codeOf(error) }));
    return `# ${title}\n\n`;
  }
}

/** 这个库开过日记没有：日记目录存在就算开过。
 *
 *  用"目录在不在"而不是配置里存一个开关：用户删掉目录就是真的不要了，
 *  再点就该重新问一次；而升级前已经在用日记的库，目录本来就在，
 *  不会被弹窗打扰。 */
async function dailyReady(root: string): Promise<boolean> {
  const first = notesConfig().dailyDir.trim().split(/[\\/]/)[0];
  if (!first) return true; // 放库根：没有"目录还没建"这回事
  try {
    const nodes = await listRoot(root);
    return nodes.some((node) => node.kind === "dir" && node.name === first);
  } catch {
    // 列不出来就别拦着，让它照常尝试创建
    return true;
  }
}

/** 打开某一天的日记：不存在就建目录、建文件、套模板。
 *  `offset` 是相对今天的天数，昨日 -1、明日 +1。
 *  `force` 跳过"这个库开过日记没有"的询问，供开启面板回调用。 */
export async function openDaily(offset = 0, force = false): Promise<void> {
  const root = workspace.vault;
  if (!root) {
    showToast(t("notes.toast.noVault"));
    return;
  }

  if (!force && !(await dailyReady(root))) {
    openDailySetup(offset);
    return;
  }

  const date = offsetDate(new Date(), offset);
  const rel = dailyRelPath(date);
  if (!rel) {
    showToast(t("notes.toast.dailyFormat"));
    return;
  }

  let created = false;
  try {
    await readNote(root, rel);
  } catch (error) {
    if (codeOf(error) !== "file.not_found") {
      showToast(t("notes.toast.openFailed", { code: codeOf(error) }));
      return;
    }
    created = true;
  }

  if (created) {
    try {
      await createNoteFile(root, rel, await templateText(root, stemOf(rel), date));
      bumpFs();
      bumpIndex();
    } catch (error) {
      showToast(t("notes.toast.createFailed", { code: codeOf(error) }));
      return;
    }
  }

  await loadInto(rel);
  markChecklist("daily");
}

/** 把模板插到光标处。与"从模板新建"共用同一份替换规则。 */
export async function insertTemplate(): Promise<void> {
  const root = workspace.vault;
  const tab = activeTab();
  const view = viewOf(workspace.activeLeaf);
  if (!root || !tab || !view) {
    showToast(t("notes.toast.noNote"));
    return;
  }

  const title = tab.path ? stemOf(tab.path) : t("notes.tab.untitled");
  const text = await templateText(root, title, new Date());
  view.dispatch(view.state.replaceSelection(text));
  view.focus();
}
