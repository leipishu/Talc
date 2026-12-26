import { EditorView } from "@codemirror/view";
import {
  githubSource,
  normalizeGithubLogin,
  normalizeGithubNumber,
  normalizeGithubProject,
  type GithubKind,
  type GithubLink,
} from "../ext/github";
import { t } from "../i18n";
import { isImeKey } from "../app/ime";

/** GitHub 语法的"编辑链接"浮层：由悬停卡 / 右键菜单 / 详情弹窗的编辑入口打开。
 *
 *  普通链接的浮层只改一个 URL；这里按语法改成用户名或「项目 + 序号」两段。
 *  输入允许写 `owner/repo`、整条 GitHub 链接以及带不带 `#` 的序号，落库前
 *  统一成 `#[gh-issue ; proj="https://github.com/owner/repo"]123` 这样的规范源码。 */

interface Field {
  label: string;
  value: string;
  placeholder: string;
}

interface PopoverAnchor {
  left: number;
  top: number;
  bottom: number;
}

interface PopoverOptions {
  fields: Field[];
  anchor: PopoverAnchor;
  onCommit: (values: string[]) => boolean;
  onClose?: (refocus: boolean) => void;
  scrollTarget?: HTMLElement | null;
}

class GithubPopover {
  private readonly box: HTMLDivElement;
  private readonly inputs: HTMLInputElement[] = [];
  private closed = false;

  constructor(private readonly options: PopoverOptions) {
    this.box = document.createElement("div");
    this.box.className = "linkpop";
    this.box.style.cssText = "display:flex;flex-direction:column;align-items:stretch;width:320px";

    for (const field of options.fields) this.appendField(field);
    document.body.append(this.box);
    this.place(options.anchor);
    this.inputs[0]?.focus();
    this.inputs[0]?.select();
    window.addEventListener("mousedown", this.outside, true);
    options.scrollTarget?.addEventListener("scroll", this.cancel, { passive: true });
  }

  /** 先按实测尺寸量好再摆：优先贴在链接下方，放不下就翻到上方，
   *  再整体夹在视口内，避免像以前那样被推到右下角。 */
  private place(anchor: PopoverAnchor): void {
    const margin = 8;
    const gap = 6;
    const width = this.box.offsetWidth;
    const height = this.box.offsetHeight;
    let left = anchor.left;
    if (left + width > window.innerWidth - margin) left = window.innerWidth - width - margin;
    left = Math.max(margin, left);
    let top = anchor.bottom + gap;
    if (top + height > window.innerHeight - margin) top = anchor.top - height - gap;
    if (top < margin) top = anchor.bottom + gap;
    top = Math.max(margin, Math.min(top, window.innerHeight - height - margin));
    this.box.style.left = `${Math.round(left)}px`;
    this.box.style.top = `${Math.round(top)}px`;
  }

  private appendField(field: Field): void {
    const row = document.createElement("div");
    row.style.cssText = "display:flex;align-items:center;gap:8px";

    const label = document.createElement("span");
    label.className = "linkpop__label";
    label.style.width = "40px";
    label.textContent = field.label;

    const input = document.createElement("input");
    input.className = "linkpop__input";
    input.style.flex = "1";
    input.value = field.value;
    input.spellcheck = false;
    input.placeholder = field.placeholder;
    input.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (isImeKey(event)) return;
      if (event.key === "Enter") {
        event.preventDefault();
        this.commit();
      } else if (event.key === "Escape") {
        event.preventDefault();
        this.close(true);
      }
    });

    row.append(label, input);
    this.box.append(row);
    this.inputs.push(input);
  }

  private outside = (event: MouseEvent): void => {
    if (!this.box.contains(event.target as Node)) this.close(true);
  };

  private cancel = (): void => this.close(true);

  private commit(): void {
    const values = this.inputs.map((input) => input.value.trim());
    if (!this.options.onCommit(values)) {
      this.inputs[0]?.focus();
      return;
    }
    this.close(false);
  }

  private close(refocus: boolean): void {
    if (this.closed) return;
    this.closed = true;
    window.removeEventListener("mousedown", this.outside, true);
    this.options.scrollTarget?.removeEventListener("scroll", this.cancel);
    this.box.remove();
    this.options.onClose?.(refocus);
  }
}

function fieldsFor(kind: GithubKind, value: string, project: string | undefined): Field[] {
  if (kind === "user") {
    return [
      {
        label: t("editor.github.userLabel"),
        value,
        placeholder: t("editor.github.userPlaceholder"),
      },
    ];
  }
  return [
    {
      label: t("editor.github.projectLabel"),
      value: project ?? "",
      placeholder: t("editor.github.projectPlaceholder"),
    },
    {
      label: t("editor.github.numberLabel"),
      value: `#${value}`,
      placeholder: t("editor.github.numberPlaceholder"),
    },
  ];
}

function applyEdit(view: EditorView, kind: GithubKind, from: number, to: number, values: string[]) {
  if (kind === "user") {
    const login = normalizeGithubLogin(values[0] ?? "");
    if (!login) return false;
    view.dispatch({ changes: { from, to, insert: githubSource("user", login) } });
    return true;
  }

  const number = normalizeGithubNumber(values[1] ?? "");
  const project = normalizeGithubProject(values[0] ?? "");
  if (!number || !project) return false;
  view.dispatch({ changes: { from, to, insert: githubSource(kind, number, project) } });
  return true;
}

type GithubHit = GithubLink & { from: number; to: number };

/** 浮层本身走动态 import：语法命中判断留在轻量包装里，这个文件只在用户
 *  真的要编辑 GitHub 链接时才下载，不进笔记模式首屏的体积预算。 */
function anchorFor(view: EditorView, found: GithubHit): PopoverAnchor {
  const start = view.coordsAtPos(found.from, 1);
  const end = view.coordsAtPos(found.to, -1);
  const center = {
    left: Math.max(8, window.innerWidth / 2 - 160),
    top: window.innerHeight / 2,
    bottom: window.innerHeight / 2,
  };
  if (!start || !end) return center;
  const left = Math.min(start.left, end.left);
  const top = Math.min(start.top, end.top);
  const bottom = Math.max(start.bottom, end.bottom);
  const onScreen = bottom >= 0 && top <= window.innerHeight && left <= window.innerWidth;
  return onScreen ? { left, top, bottom } : center;
}

export function openGithubEditor(view: EditorView, found: GithubHit): void {
  new GithubPopover({
    fields: fieldsFor(found.kind, found.value, found.project),
    anchor: anchorFor(view, found),
    onCommit: (values) => applyEdit(view, found.kind, found.from, found.to, values),
    onClose: (refocus) => {
      if (refocus) view.focus();
    },
    scrollTarget: view.scrollDOM,
  });
}
