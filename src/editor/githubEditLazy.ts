import { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { openExternal } from "../ipc";
import { t } from "../i18n";
import { openCustomMenu, type MenuItem } from "../ui/shell/menu";
import { copyText } from "../ui/shell/menuParts";
import { closeGithubHover, githubLinkAt } from "./mentions";
import { openGithubEditorAt } from "./githubOpenEdit";
import { openGithubModal } from "./githubModal";

/** 命中判定只看事件目标是否落在带 `data-gh-href` 的标记上，和普通链接
 *  `closest(".cm-link")` 的口径一致：点行尾空白、行内其它文字都只是移动光标。
 *
 *  点击与悬停都展示内容：悬停是小卡（离开即关），点击打开居中大弹窗。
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
      const target = event.target;
      if (!(target instanceof HTMLElement) || !view.dom.contains(target)) return false;
      if (target.closest("a")) return false;

      const element = target.closest<HTMLElement>("[data-gh-href]");
      if (!element) return false;
      const found = githubLinkAt(view, view.posAtDOM(element));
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
      const target = event.target;
      if (!(target instanceof Element)) return false;
      const element = target.closest<HTMLElement>("[data-gh-href]");
      if (!element) return false;
      const found = githubLinkAt(view, view.posAtDOM(element));
      if (!found) return false;

      event.preventDefault();
      event.stopPropagation();
      closeGithubHover(view);
      const items: MenuItem[] = [
        {
          label: t("editor.github.edit"),
          run: () =>
            openGithubEditorAt(view, found, { left: event.clientX, bottom: event.clientY }),
        },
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
