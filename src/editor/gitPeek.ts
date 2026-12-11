import type { EditorView } from "@codemirror/view";
import { t } from "../i18n";

/** 删除点的浮层：点一下行号槽上的红点，把被删掉的原文摊开看。
 *
 *  单例：同一时刻只开一个。文档一变、滚动、按 Esc、点别处都收起——
 *  浮层里是「基线里的原文」，正文一动它就不再对应任何位置。 */

let current: HTMLElement | null = null;
let anchor = -1;
let release: (() => void) | null = null;

export function closeGitPeek(): void {
  if (!current) return;
  current.remove();
  current = null;
  anchor = -1;
  release?.();
  release = null;
}

/** 点同一个点第二次就收起，和「点开」是一个动作的两面。 */
export function toggleGitPeek(view: EditorView, number: number, removed: string): void {
  if (current && anchor === number) {
    closeGitPeek();
    return;
  }
  closeGitPeek();

  const card = render(removed);
  view.dom.append(card);
  place(card, view, view.state.doc.line(number).from);

  current = card;
  anchor = number;
  release = listen(view);
}

function render(removed: string): HTMLElement {
  const lines = removed.split("\n");
  const card = document.createElement("div");
  card.className = "git-peek";
  card.setAttribute("role", "note");

  const head = document.createElement("div");
  head.className = "git-peek-head";
  head.textContent = t("editor.gitPeekRemoved", { count: lines.length });
  card.append(head);

  const body = document.createElement("div");
  body.className = "git-peek-body";
  for (const text of lines) {
    const row = document.createElement("div");
    row.className = "git-peek-line";
    const sign = document.createElement("span");
    sign.className = "git-peek-sign";
    sign.textContent = "-";
    const code = document.createElement("span");
    code.className = "git-peek-code";
    code.textContent = text;
    row.append(sign, code);
    body.append(row);
  }
  card.append(body);
  return card;
}

/** 贴在行号槽右边、对齐到被点的那一行；出界就往上收。 */
function place(card: HTMLElement, view: EditorView, pos: number): void {
  const host = view.dom.getBoundingClientRect();
  const gutters = view.dom.querySelector(".cm-gutters")?.getBoundingClientRect();
  const left = (gutters ? gutters.right - host.left : 56) + 8;
  const at = view.coordsAtPos(pos);
  const top = at ? at.top - host.top : 0;
  const limit = host.height - card.offsetHeight - 8;
  card.style.left = `${Math.round(left)}px`;
  card.style.top = `${Math.round(Math.max(8, Math.min(top, limit)))}px`;
}

function listen(view: EditorView): () => void {
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === "Escape") closeGitPeek();
  };
  const onDown = (event: MouseEvent): void => {
    if (current && !current.contains(event.target as Node)) closeGitPeek();
  };
  const scroller = view.scrollDOM;
  // 捕获阶段：栏内任何一次点击都能先关掉，不必等冒泡到具体控件
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("mousedown", onDown, true);
  scroller.addEventListener("scroll", closeGitPeek, { passive: true });
  return () => {
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("mousedown", onDown, true);
    scroller.removeEventListener("scroll", closeGitPeek);
  };
}
