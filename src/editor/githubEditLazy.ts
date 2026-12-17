import { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { scanGithubLinks, type GithubLink } from "../ext/github";
import { openExternal } from "../ipc";
import { t } from "../i18n";
import { openCustomMenu, type MenuItem } from "../ui/shell/menu";
import { copyText } from "../ui/shell/menuParts";
import { closeGithubHover, githubLinkAt, githubLinkAtPoint } from "./mentions";
import { openGithubEditorAt } from "./githubOpenEdit";
import { openGithubModal } from "./githubModal";

type GithubHit = GithubLink & { from: number; to: number };

function fromElement(view: EditorView, element: Element): GithubHit | null {
  const host = element.closest<HTMLElement>("[data-gh-href]");
  if (!host || !view.dom.contains(host)) return null;
  return githubLinkAt(view, view.posAtDOM(host));
}

/** 点下的位置是否落在链接的视觉矩形里（带容差，兜住行高留白与分段边界）。 */
function nearLink(view: EditorView, x: number, y: number, link: GithubHit): boolean {
  const start = view.coordsAtPos(link.from, 1);
  const end = view.coordsAtPos(link.to, -1);
  if (!start || !end) return false;
  const left = Math.min(start.left, end.left) - 4;
  const right = Math.max(start.right, end.right) + 4;
  const top = Math.min(start.top, end.top) - 8;
  const bottom = Math.max(start.bottom, end.bottom) + 8;
  return x >= left && x <= right && y >= top && y <= bottom;
}

/** 点击命中的几何兜底：拿不到精确位置时，按元素所在的 `.cm-line` 逐条找。 */
function hitByGeometry(view: EditorView, x: number, y: number): GithubHit | null {
  const pos = view.posAtCoords({ x, y });
  if (pos !== null) {
    const line = view.state.doc.lineAt(pos);
    if (line.text.includes("[")) {
      const hit = scanGithubLinks(line.text, line.from).find((link) => nearLink(view, x, y, link));
      if (hit) return hit;
    }
  }
  for (const node of document.elementsFromPoint(x, y)) {
    if (!(node instanceof Element) || !view.dom.contains(node)) continue;
    const lineEl = node.closest<HTMLElement>(".cm-line");
    if (!lineEl) continue;
    const line = view.state.doc.lineAt(view.posAtDOM(lineEl));
    if (!line.text.includes("[")) continue;
    const hit = scanGithubLinks(line.text, line.from).find((link) => nearLink(view, x, y, link));
    if (hit) return hit;
  }
  return null;
}

/** 重做后的点击判定，按可靠性从高到低：
 *  1. 事件目标自身或 `elementsFromPoint` 里带 `data-gh-href` 的标记；
 *  2. 与悬停完全相同的坐标口径（能触发悬停就一定能点）；
 *  3. 链接字符矩形兜底（行内上下留白、分段边界）。 */
function hitAt(view: EditorView, event: MouseEvent): GithubHit | null {
  const target = event.target;
  if (!(target instanceof Element) || !view.dom.contains(target)) return null;
  if (target.closest("a") || target.closest(".cm-tooltip")) return null;

  const direct = fromElement(view, target);
  if (direct) return direct;
  for (const node of document.elementsFromPoint(event.clientX, event.clientY)) {
    if (!(node instanceof Element) || !view.dom.contains(node)) continue;
    const found = fromElement(view, node);
    if (found) return found;
  }
  return (
    githubLinkAtPoint(view, event.clientX, event.clientY) ??
    hitByGeometry(view, event.clientX, event.clientY)
  );
}

function openLink(view: EditorView, found: GithubHit, event: MouseEvent): void {
  if (event.ctrlKey || event.metaKey) {
    void openExternal(found.href).catch(() => undefined);
    return;
  }
  openGithubModal(view, found);
}

/** 点击与悬停都展示内容：悬停是小卡（离开即关），点击打开居中大弹窗。
 *  点击在 mousedown 阶段直接结算并返回 true，CodeMirror 不会再把它当成
 *  选区 / 光标落点——不会出现"点不出来、还顺手挪了光标或选中文字"。 */
export function githubEditor(): Extension {
  return EditorView.domEventHandlers({
    pointerdown(event, view) {
      if (event.button !== 0) return false;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.(".cm-tooltip")) return false;
      closeGithubHover(view);
      return false;
    },
    mousedown(event, view) {
      if (event.button !== 0 || event.altKey || event.shiftKey) return false;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.(".cm-tooltip")) return false;

      closeGithubHover(view);
      const found = hitAt(view, event);
      if (!found) return false;

      event.preventDefault();
      event.stopPropagation();
      openLink(view, found, event);
      return true;
    },
    contextmenu(event, view) {
      const found = hitAt(view, event);
      if (!found) return false;

      event.preventDefault();
      event.stopPropagation();
      closeGithubHover(view);
      const items: MenuItem[] = [
        { label: t("editor.github.edit"), run: () => openGithubEditorAt(view, found) },
        {
          label: t("ctx.openLink"),
          run: () => void openExternal(found.href).catch(() => undefined),
        },
        { label: t("editor.github.copyLink"), run: () => void copyText(found.href) },
      ];
      openCustomMenu({ x: event.clientX, y: event.clientY, title: found.label, items });
      return true;
    },
  });
}
