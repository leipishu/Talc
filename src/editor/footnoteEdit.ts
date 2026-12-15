import { hoverTooltip } from "@codemirror/view";
import type { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { t } from "../i18n";

/** 脚注的两头：`[^1]` 是引用，`[^1]: 正文` 是定义。
 *
 *  编辑器里这两件事都要顺手：
 *    - 插入：格式栏 / 斜杠菜单一条命令，正文里留编号，文末补定义行，
 *      光标直接落在定义处——不用记语法；
 *    - 往返：点编号跳到定义，点定义行开头的编号跳回第一个引用；
 *    - 悬停：编号上停一下就能看到这条脚注写了什么。 */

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
