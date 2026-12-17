import type { EditorView } from "@codemirror/view";
import type { GithubLink } from "../ext/github";
import { t } from "../i18n";
import { cardFor } from "./githubCard";
import { openGithubEditorAt } from "./githubOpenEdit";

type GithubHit = GithubLink & { from: number; to: number };

const FOCUSABLE =
  "a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex='-1'])";

function trapFocus(root: HTMLElement, event: KeyboardEvent): void {
  const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => element.offsetParent !== null,
  );
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) {
    event.preventDefault();
    return;
  }
  const active = document.activeElement;
  if (event.shiftKey && (active === first || active === root)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

function modalHead(onClose: () => void): HTMLElement {
  const head = document.createElement("div");
  head.style.cssText =
    "display:flex;align-items:center;gap:8px;padding:10px 16px;border-bottom:1px solid var(--stroke)";
  const title = document.createElement("span");
  title.style.cssText =
    "flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:600;color:var(--text-2)";
  title.textContent = t("editor.github.details");

  const close = document.createElement("button");
  close.type = "button";
  close.className = "ui-hit ui-btn is-ghost is-neutral is-sm";
  close.textContent = "✕";
  close.title = t("create.close");
  close.setAttribute("aria-label", t("create.close"));
  close.addEventListener("click", onClose);
  head.append(title, close);
  return head;
}

/** 点击 GitHub 语法打开的居中大弹窗：和悬停卡同一份内容，只是更宽、正文更高，
 *  并且带关闭按钮与编辑入口。外壳复用 `.ui-scrim` / `.ui-dialog`，不新增 CSS 类。 */
let activeClose: (() => void) | null = null;

export function openGithubModal(view: EditorView, link: GithubHit): void {
  // 同一时刻只留一个详情弹窗
  activeClose?.();
  activeClose = null;

  const scrim = document.createElement("div");
  scrim.className = "ui-scrim";

  const dialog = document.createElement("div");
  dialog.className = "ui-dialog is-lg";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-label", t("editor.github.details"));
  dialog.tabIndex = -1;
  dialog.style.cssText = "max-height:min(86vh, 780px)";

  const root = document.getElementById("root");
  const wasInert = root?.inert ?? false;
  const previous = document.activeElement as HTMLElement | null;
  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    if (activeClose === close) activeClose = null;
    document.removeEventListener("keydown", onKey, true);
    scrim.remove();
    if (root) root.inert = wasInert;
    previous?.focus();
  };
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === "Tab") {
      trapFocus(dialog, event);
      return;
    }
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    close();
  };

  const head = modalHead(close);
  const body = document.createElement("div");
  body.style.cssText = "min-height:0;overflow:auto";
  body.append(
    cardFor(link, {
      variant: "modal",
      onEdit: (anchor) => {
        close();
        openGithubEditorAt(view, link, anchor);
      },
    }),
  );
  dialog.append(head, body);
  dialog.addEventListener("click", (event) => event.stopPropagation());
  scrim.addEventListener("click", close);
  scrim.append(dialog);
  document.body.append(scrim);
  activeClose = close;

  if (root) root.inert = true;
  document.addEventListener("keydown", onKey, true);
  dialog.focus();
}
