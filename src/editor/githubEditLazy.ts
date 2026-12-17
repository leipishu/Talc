import { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { scanGithubLinks, type GithubLink } from "../ext/github";
import { openExternal } from "../ipc";
import { t } from "../i18n";
import { openCustomMenu, type MenuItem } from "../ui/shell/menu";
import { copyText } from "../ui/shell/menuParts";
import { closeGithubHover, githubLinkAt } from "./mentions";
import { openGithubEditorAt } from "./githubOpenEdit";
import { openGithubModal } from "./githubModal";

type GithubHit = GithubLink & { from: number; to: number };

/** 命中点是否落在链接的视觉矩形里（带一点容差）。
 *  行高比字形高时，点在上下留白里会落到 `.cm-line` 而不是 span，
 *  只看 `closest` 会变成"老点不到"；这里用字符矩形兜底。 */
function nearLink(view: EditorView, event: MouseEvent, link: GithubHit): boolean {
  const start = view.coordsAtPos(link.from, 1);
  const end = view.coordsAtPos(link.to, -1);
  if (!start || !end) return false;
  const left = Math.min(start.left, end.left) - 3;
  const right = Math.max(start.right, end.right) + 3;
  const top = Math.min(start.top, end.top) - 6;
  const bottom = Math.max(start.bottom, end.bottom) + 6;
  const { clientX, clientY } = event;
  return clientX >= left && clientX <= right && clientY >= top && clientY <= bottom;
}

/** 先按 DOM 标记命中；点偏一点（行内上下留白 / 分段边界）时退回几何判定。 */
function hitAt(view: EditorView, event: MouseEvent): GithubHit | null {
  const target = event.target;
  if (!(target instanceof Element) || !view.dom.contains(target)) return null;
  if (target.closest("a") || target.closest(".cm-tooltip")) return null;

  const element = target.closest<HTMLElement>("[data-gh-href]");
  if (element) {
    const found = githubLinkAt(view, view.posAtDOM(element));
    if (found) return found;
  }
  const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
  if (pos === null) return null;
  const line = view.state.doc.lineAt(pos);
  if (!line.text.includes("[")) return null;
  return scanGithubLinks(line.text, line.from).find((link) => nearLink(view, event, link)) ?? null;
}

/** 点击与悬停都展示内容：悬停是小卡（离开即关），点击打开居中大弹窗。
 *  编辑入口放在悬停卡 / 右键菜单 / 弹窗里，不再用「点一下改链接」和悬停抢语义。 */
export function githubEditor(): Extension {
  return EditorView.domEventHandlers({
    mousedown(event, view) {
      if (event.button !== 0) return false;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.(".cm-tooltip")) return false;
      closeGithubHover(view);
      return false;
    },
    click(event, view) {
      if (event.button !== 0 || event.altKey || event.shiftKey) return false;
      const found = hitAt(view, event);
      if (!found) return false;

      closeGithubHover(view);
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        void openExternal(found.href).catch(() => undefined);
        return true;
      }
      event.preventDefault();
      openGithubModal(view, found);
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
