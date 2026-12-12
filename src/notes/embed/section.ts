/** 从正文里切出一节或一块（Obsidian 的 `![[笔记#小节]]` / `![[笔记#^块]]`）。
 *
 *  纯字符串处理：不碰磁盘、不碰 DOM。切法要能单测，编辑器与预览才能共用，
 *  也才不会出现"预览切对了、正文切歪了"这种两套实现的老问题。
 *  front-matter 由调用方先剥掉（`splitFrontMatter`）。 */

export interface Heading {
  level: number;
  text: string;
}

const HEADING = /^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/;

export function headingOf(line: string): Heading | null {
  const match = HEADING.exec(line);
  if (!match) return null;
  return { level: match[1].length, text: match[2].trim() };
}

function tidy(lines: string[]): string {
  return lines.join("\n").replace(/^\n+/, "").replace(/\s+$/, "");
}

/** `![[笔记#小节]]`：从这一节的开头吃到下一个同级或更高级标题之前。
 *  `![[笔记#一级#二级]]` 只认最细的那一级（前面的层级是给人看的路径）。
 *  找不到返回 null——调用方要能区分"空小节"与"没有这一节"。 */
export function sectionOf(body: string, heading: string): string | null {
  const wanted = heading.trim().split("#").pop()?.trim().toLowerCase() ?? "";
  if (!wanted) return null;

  const lines = body.split(/\r?\n/);
  let start = -1;
  let level = 0;

  for (let index = 0; index < lines.length; index++) {
    const found = headingOf(lines[index]);
    if (!found) continue;

    if (start < 0) {
      if (found.text.toLowerCase() === wanted) {
        start = index;
        level = found.level;
      }
      continue;
    }
    if (found.level <= level) return tidy(lines.slice(start, index));
  }
  return start < 0 ? null : tidy(lines.slice(start));
}

function escapeRe(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** `![[笔记#^块]]`：块标识所在的那一段。
 *
 *  段落按"连续非空行"取：普通段落正好是一段，列表会把相邻条目一起带进来——
 *  比只取一行更接近用户心里的"这一块"。块标识本身不渲染（与 Obsidian 一致）。 */
export function blockOf(body: string, id: string): string | null {
  const mark = id.trim().replace(/^\^/, "");
  if (!mark) return null;

  const needle = new RegExp(`(^|\\s)\\^${escapeRe(mark)}\\s*$`);
  const lines = body.split(/\r?\n/);
  const at = lines.findIndex((line) => needle.test(line));
  if (at < 0) return null;

  let first = at;
  let last = at;
  while (first > 0 && lines[first - 1].trim() && !headingOf(lines[first - 1])) first--;
  while (last + 1 < lines.length && lines[last + 1].trim() && !headingOf(lines[last + 1])) last++;

  const slice = lines.slice(first, last + 1);
  // 块标识可能落在这一段中间的某一行（段落第一行、列表第二条……），
  // 只处理那一行，别把别的行尾空格也抹掉
  const marked = at - first;
  slice[marked] = slice[marked].replace(needle, "$1").replace(/\s+$/, "");
  return slice.join("\n").trim();
}
