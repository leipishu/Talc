/** 行内代码里的 `[[x]]` 是示例文本，不该变成链接。
 *  按反引号切成若干段：偶数段是正文，奇数段是代码。 */
function replaceOutsideCode(line: string, run: (segment: string) => string): string {
  return line
    .split(/(`+[^`]*`+)/g)
    .map((part, index) => (index % 2 === 1 ? part : run(part)))
    .join("");
}

/** `[[target]]` and `[[target|alias]]` are not CommonMark, so they are rewritten
 *  into ordinary links before parsing. Fenced code is left untouched. */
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

      return replaceOutsideCode(line, (segment) =>
        segment.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match, target, alias) => {
          const label = String(alias ?? target).trim();
          const href = `#wikilink:${encodeURIComponent(String(target).trim())}`;
          return `[${label}](${href})`;
        }),
      );
    })
    .join("\n");
}
