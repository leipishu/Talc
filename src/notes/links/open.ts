import { EditorView } from "@codemirror/view";
import { showToast } from "../../app/store";
import { t } from "../../i18n";
import { viewOf } from "../editor/cache";
import { codeOf } from "../errors";
import { createNoteFile, joinPath } from "../fs";
import { loadInto } from "../io";
import { bumpIndex } from "../index/state";
import { resolveTarget } from "../index/lookup";
import { activeTab } from "../store/tabs";
import { goBack, goForward, pushHistory, settleHistory } from "../store/history";
import { splitActive } from "../store/pane";
import { workspace } from "../store/workspace";

/** 笔记内部的导航：打开某篇的第几行、点未解析链接去创建、前进后退。
 *
 *  三条路径（文件树、搜索结果、正文链接）都收敛到 `openPath`，
 *  这样历史栈、分屏、滚动定位只需要维护一份。 */

const CONFIRM_KEY = "talc.notes.linkCreate.v1";

function positionOf(view: EditorView, line: number): number {
  const doc = view.state.doc;
  const number = Math.min(Math.max(line, 1), Math.max(doc.lines, 1));
  return doc.line(number).from;
}

/** 跳到某一行。编辑器可能还没挂载完（刚切过去的标签要补读正文），
 *  所以给几次重试；一直拿不到视图就放弃——用户至少已经看到那篇笔记了。 */
export function revealLine(line: number, attempt = 0): void {
  const view = viewOf(workspace.activeLeaf);
  if (!view) {
    if (attempt < 8) window.setTimeout(() => revealLine(line, attempt + 1), 60);
    return;
  }
  const at = positionOf(view, line);
  view.dispatch({
    selection: { anchor: at },
    effects: EditorView.scrollIntoView(at, { y: "center" }),
  });
  view.focus();
}

export async function openPath(
  path: string,
  line = 1,
  options: { split?: boolean; history?: boolean } = {},
): Promise<void> {
  if (!workspace.vault) return;
  if (options.history !== false) pushHistory({ path, line });
  if (options.split) splitActive("right");
  await loadInto(path);
  revealLine(line);
}

/** 前进/后退：落点按记录的行号定位。 */
export async function navigate(direction: "back" | "forward"): Promise<void> {
  const entry = direction === "back" ? goBack() : goForward();
  if (!entry) return;
  await openPath(entry.path, entry.line, { history: false });
  settleHistory();
}

/** 点击未解析链接：第一次确认，之后直接建。 */
export async function createFromLink(name: string): Promise<void> {
  const root = workspace.vault;
  if (!root) return;
  const path = joinPath(root, `${name}.md`);

  if (window.localStorage.getItem(CONFIRM_KEY) !== "1") {
    const ok = window.confirm(t("notes.link.createConfirm", { name }));
    if (!ok) return;
    window.localStorage.setItem(CONFIRM_KEY, "1");
  }

  try {
    await createNoteFile(root, path, `# ${name}\n\n`);
  } catch (error) {
    // 已存在（比如外面刚建好）：直接打开，不算失败
    if (codeOf(error) !== "file.exists") {
      showToast(t("notes.toast.createFailed", { code: codeOf(error) }));
      return;
    }
  }

  bumpIndex();
  await openPath(path);
}

/** 正文里的 `[[目标]]`：能解析就跳，解析不到就按同名创建。 */
export async function openWikiTarget(target: string): Promise<void> {
  const from = activeTab()?.path;
  if (!from) return;
  const resolved = resolveTarget(from, target);
  if (resolved) {
    await openPath(resolved);
    return;
  }
  await createFromLink(target.split("#")[0].trim());
}
