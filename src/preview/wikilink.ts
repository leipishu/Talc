/** 行内代码里的 `[[x]]` 是示例文本，不该变成链接。
 *  按反引号切成若干段：偶数段是正文，奇数段是代码。 */
function replaceOutsideCode(line: string, run: (segment: string) => string): string {
  return line
    .split(/(`+[^`]*`+)/g)
    .map((part, index) => (index % 2 === 1 ? part : run(part)))
    .join("");
}

/** `[[target]]` 与 `[[target|alias]]` 不是 CommonMark，解析前改写成普通链接。
 *
 *  **不碰 `![[…]]`**：那是嵌入，由 markdown-it 的内联规则（`markdown.ts`）
 *  与编辑器共同处理。以前在这里把嵌入改写成 `![x](x)`，于是笔记嵌入变成了
 *  一张指向 `.md` 的破图——两种写法从这一步就该分开。
 *
 *  正则前面的 `[^!]` 就是这条分界：`![[` 让匹配从 `[` 起不来，
 *  而前一个字符本身要原样留下（它可能是上一个链接的 `]`）。 */
const LINK = /(^|[^!])\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;

function links(segment: string): string {
  return segment.replace(LINK, (_match, lead: string, target: string, alias?: string) => {
    const label = String(alias ?? target).trim();
    const href = `#wikilink:${encodeURIComponent(String(target).trim())}`;
    return `${lead}[${label}](${href})`;
  });
}

/** Fenced code is left untouched. */
export function replaceWikilinks(body: string): string {
  let inFence = false;

  return body
    .split("\n")
    .map((line) => {
      if (/^\s*```/.test(line)) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;

      return replaceOutsideCode(line, links);
    })
    .join("\n");
}
