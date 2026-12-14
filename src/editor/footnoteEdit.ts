import { EditorView } from "@codemirror/view";
import { hoverTooltip } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { t } from "../i18n";

/** 脚注的两头：`[^1]` 是引用，`[^1]: 正文` 是定义。
 *
 *  编辑器里这两件事都要顺手：
 *    - 插入：格式栏 / 斜杠菜单一条命令，正文里留编号，文末补定义行，
 *      光标直接落在定义处——不用记语法；
 *    - 往返：点编号跳到定义，点定义行跳回第一个引用；
 *    - 悬停：编号上停一下就能看到这条脚注写了什么。 */

/** 定义行 → 第一个引用。 */
function firstRef(state: EditorView["state"], label: string): number | null {
  const needle = `[^${label}]`;
  const text = state.doc.toString();
  const def = text.indexOf(`[^${label}]:`);
  const at = text.indexOf(needle);
  if (at < 0 || at === def) return null;
  return at + needle.length;
}

/** 点定义行跳回引用。`cm-fn-def` 是定义行上的行类。 */
export function footnoteBacklink(): Extension {
  return EditorView.domEventHandlers({
    click(event, view) {
      if (event.button !== 0 || event.ctrlKey || event.metaKey) return false;
      // 在定义行里拖着选文字时不要跳走（松手那一下也会触发 click）
      const picked = window.getSelection();
      if (picked && !picked.isCollapsed) return false;
      const line = (event.target as HTMLElement | null)?.closest(".cm-fn-def");
      if (!line) return false;
      const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (pos == null) return false;
      const text = view.state.doc.lineAt(pos).text;
      const label = /^\s*\[\^([^\]\s]+)\]/.exec(text)?.[1];
      if (!label) return false;
      const target = firstRef(view.state, label);
      if (target == null) return false;
      event.preventDefault();
      view.dispatch({ selection: { anchor: target }, scrollIntoView: true });
      return true;
    },
  });
}

/** 悬停编号：显示这条脚注的正文。 */
export function footnoteHover(): Extension {
  return hoverTooltip(
    (view, pos) => {
      const line = view.state.doc.lineAt(pos);
      const at = pos - line.from;
      // 只认编号本身（widget 覆盖的区间）
      const before = line.text.slice(0, at);
      const match = /\[\^([^\]\s]+)\]$/.exec(before);
      if (!match) return null;
      const body = definitionOf(view.state, match[1]);
      if (!body) return null;
      return {
        pos: line.from + before.length - match[0].length,
        end: line.from + before.length,
        above: false,
        create: () => {
          const box = document.createElement("div");
          box.style.cssText = "max-width:320px;font-size:12px;line-height:1.6";
          const title = document.createElement("div");
          title.style.cssText = "color:var(--text-3);margin-bottom:2px";
          title.textContent = `${t("editor.footnote.hint")} ${match[1]}`;
          const text = document.createElement("div");
          text.textContent = body;
          box.append(title, text);
          return { dom: box };
        },
      };
    },
    { hoverTime: 320 },
  );
}

/** 定义正文（去掉 `[^x]:` 前缀）。 */
function definitionOf(state: EditorView["state"], label: string): string | null {
  const lines = state.doc.toString().split("\n");
  const head = `[^${label}]:`;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? "";
    if (!line.trimStart().startsWith(head)) continue;
    const parts = [line.slice(line.indexOf(head) + head.length).trim()];
    // 续行：定义下面的缩进行属于同一条脚注
    for (let next = index + 1; next < lines.length; next++) {
      const candidate = lines[next] ?? "";
      if (!/^\s{2,}\S/.test(candidate)) break;
      parts.push(candidate.trim());
    }
    return parts.join(" ").trim();
  }
  return null;
}
