import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import type { Clip } from "./marks";
import { embedOfImage, embedOfWiki, type EmbedRef } from "./embedRef";

/** 认三种写法：
 *  - `![说明](路径)`（标准 markdown，只有图片）
 *  - `![[路径]]` / `![[路径|说明]]`（双链嵌入：图片按扩展名认，其余是笔记）
 *  - `@image#1:路径`（剪贴板图片落到正文里的写法）
 *
 *  这里只负责"认出来是什么"，不负责怎么画：图片去 `embed.ts`，
 *  笔记去 `noteEmbed.ts`，预览侧去 `preview/markdown.ts` 的内联规则。
 *  三条路径共用这一份拆法，才不会出现"编辑器认、预览不认"。 */

interface Rule {
  /** 行里没有这个子串就不必跑正则 */
  test: string;
  re: RegExp;
  make: (
    match: RegExpExecArray,
    from: number,
    to: number,
    defs: Map<string, string>,
  ) => EmbedRef | null;
}

const RULES: Rule[] = [
  {
    test: "![",
    re: /!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g,
    make: (match, from, to) => embedOfImage(match[2], match[1], from, to),
  },
  {
    // `![说明][标签]`：目标在别处的 `[标签]: 路径` 定义行里
    test: "![",
    re: /!\[([^\]]*)\]\[([^\]]*)\]/g,
    make: (match, from, to, defs) => {
      const label = (match[2] || match[1]).trim().toLowerCase();
      const target = defs.get(label);
      return target ? embedOfImage(target, match[1], from, to) : null;
    },
  },
  {
    // `![说明]` 简写：同样去定义表里找，找不到就当普通文字。
    // 后面跟着 `[` 的是完整引用式写法，别把它的前缀再认一遍。
    test: "![",
    re: /!\[([^\]]*)\](?!\(|\[)/g,
    make: (match, from, to, defs) => {
      const target = defs.get(match[1].trim().toLowerCase());
      return target ? embedOfImage(target, match[1], from, to) : null;
    },
  },
  {
    test: "![[",
    re: /!\[\[([^\]\n]+)\]\]/g,
    make: (match, from, to) => embedOfWiki(match[1], from, to),
  },
  {
    test: "@image#",
    re: /@image#\d+:\s*([^\s)\]}]+)/g,
    make: (match, from, to) => embedOfImage(match[1], "", from, to),
  },
];

/** 代码里的 `![](x)` 是示例文本，不该变成图片。 */
const CODE_NODES = new Set(["FencedCode", "CodeBlock", "InlineCode", "CodeText"]);

function inCode(state: EditorState, pos: number): boolean {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
  while (node) {
    if (CODE_NODES.has(node.name)) return true;
    node = node.parent;
  }
  return false;
}

/** 扫描这个窗口里的嵌入引用。按行扫而不是按语法树走：
 *  后两种写法在 markdown 里只是普通文字，语法树根本不会给节点。 */
/** 引用式图片的目标表：`[标签]: 路径`。扫整篇——定义可以写在文末。
 *  路径允许写成 `<...>`（含空格或括号时 Markdown 的写法），去掉尖括号。 */
function definitions(state: EditorState): Map<string, string> {
  const map = new Map<string, string>();
  const def = /^\s{0,3}\[([^\]]+)\]:\s*(?:<([^>\n]+)>|(\S+))/;
  for (const line of state.doc.toString().split("\n")) {
    const match = def.exec(line);
    const target = match?.[2] ?? match?.[3];
    if (match && target) map.set(match[1].trim().toLowerCase(), target);
  }
  return map;
}

export function scanEmbeds(state: EditorState, clip: Clip): EmbedRef[] {
  const out: EmbedRef[] = [];
  const defs = definitions(state);
  const first = state.doc.lineAt(clip.from).number;
  const last = state.doc.lineAt(Math.min(clip.to, state.doc.length)).number;

  for (let number = first; number <= last; number++) {
    const line = state.doc.line(number);
    // 绝大多数行里没有嵌入，先做一次子串判断再跑正则
    if (!line.text.includes("![") && !line.text.includes("@image#")) continue;

    for (const rule of RULES) {
      if (!line.text.includes(rule.test)) continue;
      rule.re.lastIndex = 0;
      let match: RegExpExecArray | null = rule.re.exec(line.text);
      while (match) {
        const from = line.from + match.index;
        const ref = inCode(state, from)
          ? null
          : rule.make(match, from, from + match[0].length, defs);
        if (ref) out.push(ref);
        match = rule.re.exec(line.text);
      }
    }
  }
  return out;
}
