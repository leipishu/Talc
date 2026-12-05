import type { EditorView } from "@codemirror/view";
import { showToast } from "../../app/store";
import { t } from "../../i18n";
import { viewOf } from "../editor/cache";
import { codeOf } from "../errors";
import { createNoteFile, joinPath, notePath, parentOf } from "../fs";
import { loadInto } from "../io";
import { bumpIndex } from "../index/state";
import { resolveTarget } from "../index/lookup";
import { activeTab, samePath } from "../store/tabs";
import { goBack, goForward, pushHistory, settleHistory } from "../store/history";
import { splitActive } from "../store/pane";
import { workspace } from "../store/workspace";
import { markChecklist } from "../onboarding/checklistStore";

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

/** 把某一行滚到视口中间。
 *
 *  不用 `EditorView.scrollIntoView`：那是一个 StateEffect 工厂，但 import 它是
 *  runtime 引用，会把整个 @codemirror/view 拖进笔记外壳的首屏——为了滚动一
 *  行代码多下载 40KB 不划算。这里直接用视图实例自己的坐标与滚动容器。 */
function center(view: EditorView, at: number): void {
  const coords = view.coordsAtPos(at);
  if (!coords) return;
  const scroller = view.scrollDOM;
  const box = scroller.getBoundingClientRect();
  scroller.scrollTop += coords.top - box.top - scroller.clientHeight / 2 + 12;
}

/** 跳到某一行。
 *
 *  刚打开的笔记要等两件事：编辑器挂载完、并且已经换成这一篇的正文。
 *  只看视图存不存在是不够的——切换标签时视图还是上一份文档，此时按行号定位
 *  会落在旧文档里，表现就是"点了反链却停在第 1 行"。用正文长度对齐来判断
 *  切换是否完成，比等固定帧数稳。 */
export function revealLine(line: number, attempt = 0): void {
  const tab = activeTab();
  const view = viewOf(workspace.activeLeaf);
  const ready = Boolean(view && tab && !tab.stale && view.state.doc.length === tab.text.length);
  if (!view || !ready) {
    if (attempt < 24) window.setTimeout(() => revealLine(line, attempt + 1), 50);
    return;
  }
  const at = positionOf(view, line);
  view.dispatch({ selection: { anchor: at } });
  center(view, at);
  view.focus();
}

/** 当前正在看的位置：路径 + 光标所在行。历史栈存的就是它。 */
export function currentPosition(): { path: string; line: number } | null {
  const tab = activeTab();
  if (!tab?.path) return null;
  const view = viewOf(workspace.activeLeaf);
  const line = view ? view.state.doc.lineAt(view.state.selection.main.head).number : 1;
  return { path: tab.path, line };
}

export async function openPath(
  path: string,
  line = 1,
  options: { split?: boolean; side?: "right" | "bottom"; history?: boolean } = {},
): Promise<void> {
  const root = workspace.vault;
  if (!root) return;
  // 索引给的是相对路径，标签与历史里统一存绝对路径：两边混着放，
  // 同一个文件会被当成两个标签，`samePath` 也就去不了重。
  const target = notePath(root, path);

  if (options.history !== false) {
    // 入栈的是"从哪儿来"：把当前这一篇记下来，后退才回得去
    const from = currentPosition();
    if (from && !samePath(from.path, target)) pushHistory(from);
  }
  if (options.split) {
    // 分屏时强制开一个新标签：否则"已经开着"会把焦点带回原来的窗格，
    // 新窗格空着，看起来像分屏没生效。
    const leafId = splitActive(options.side ?? "right");
    await loadInto(target, { leafId: leafId ?? undefined, force: true });
  } else {
    await loadInto(target);
  }
  revealLine(line);
}

/** 前进/后退：落点按记录的行号定位。 */
export async function navigate(direction: "back" | "forward"): Promise<void> {
  const current = currentPosition();
  const entry = direction === "back" ? goBack(current) : goForward(current);
  if (!entry) return;
  await openPath(entry.path, entry.line, { history: false });
  settleHistory();
}

/** 点击未解析链接：第一次确认，之后直接建。
 *
 *  建在**当前笔记所在目录**，不是库根：`[[待办]]` 写在 `项目/` 里，
 *  新文件出现在 `项目/` 才符合"就地展开"的直觉。 */
export async function createFromLink(name: string, near?: string): Promise<void> {
  const root = workspace.vault;
  if (!root) return;
  const dir = near ? parentOf(near) : root;
  const path = joinPath(dir, `${name}.md`);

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
    markChecklist("link");
    return;
  }
  await createFromLink(target.split("#")[0].trim(), from);
  markChecklist("link");
}
