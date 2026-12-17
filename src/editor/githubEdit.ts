import { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import {
  githubSource,
  normalizeGithubLogin,
  normalizeGithubNumber,
  normalizeGithubProject,
  type GithubKind,
} from "../ext/github";
import { t } from "../i18n";
import { openExternal } from "../ipc";
import { githubLinkAt } from "./mentions";

/** GitHub 语法的"编辑链接"：左键弹浮窗，Ctrl/Cmd+左键跳 GitHub。
 *
 *  普通链接的浮层只改一个 URL；这里按语法改成用户名或「项目 + 序号」两段。
 *  输入允许写 `owner/repo`、整条 GitHub 链接以及带不带 `#` 的序号，落库前
 *  统一成 `#[gh-issue ; proj="https://github.com/owner/repo"]123` 这样的规范源码。 */

interface Field {
  label: string;
  value: string;
  placeholder: string;
}

interface PopoverOptions {
  fields: Field[];
  anchor: { left: number; bottom: number };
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
    const left = Math.min(options.anchor.left, window.innerWidth - 336);
    const top = Math.min(options.anchor.bottom + 6, window.innerHeight - 120);
    this.box.style.left = `${Math.round(Math.max(8, left))}px`;
    this.box.style.top = `${Math.round(Math.max(8, top))}px`;

    for (const field of options.fields) this.appendField(field);
    document.body.append(this.box);
    this.inputs[0]?.focus();
    this.inputs[0]?.select();
    window.addEventListener("mousedown", this.outside, true);
    options.scrollTarget?.addEventListener("scroll", this.cancel, { passive: true });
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

/** 直观模式的原子 widget 和普通链接共用一个类名，所以按文档位置扫语法，
 *  不靠 DOM 上的类名。这样混合模式露出标记时也能点同一处弹浮层。 */
export function githubEditor(): Extension {
  return EditorView.domEventHandlers({
    click(event, view) {
      if (event.button !== 0 || event.altKey || event.shiftKey) return false;
      const target = event.target;
      if (!(target instanceof HTMLElement) || !view.dom.contains(target)) return false;
      if (target.closest("a")) return false;

      const coords = view.posAtCoords({ x: event.clientX, y: event.clientY });
      const pos = coords ?? view.posAtDOM(target);
      const found = githubLinkAt(view, pos);
      if (!found) return false;

      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        void openExternal(found.href).catch(() => undefined);
        return true;
      }

      const rect = target.getBoundingClientRect();
      event.preventDefault();
      openPopover({
        fields: fieldsFor(found.kind, found.value, found.project),
        anchor: { left: rect.left, bottom: rect.bottom },
        onCommit: (values) => applyEdit(view, found.kind, found.from, found.to, values),
        onClose: (refocus) => {
          if (refocus) view.focus();
        },
        scrollTarget: view.scrollDOM,
      });
      return true;
    },
  });
}

function openPopover(options: PopoverOptions): void {
  new GithubPopover(options);
}
