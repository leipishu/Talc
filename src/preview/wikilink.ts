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

      return line.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match, target, alias) => {
        const label = String(alias ?? target).trim();
        const href = `#wikilink:${encodeURIComponent(String(target).trim())}`;
        return `[${label}](${href})`;
      });
    })
    .join("\n");
}
