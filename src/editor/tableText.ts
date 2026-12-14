/** GFM 表格的行内文本：切分与转义。
 *
 *  单独成文件是因为这两件事只跟"文本怎么切"有关，跟 widget 的 DOM 无关，
 *  也方便直接写测试。 */

/** 按 `|` 切单元格，但 `\|` 是转义的竖线，属于内容。
 *  以前直接 `split("|")`：`` `a\|b` `` 会被切成两格，转义管道那一行永远错位。 */
export function splitRow(line: string): string[] {
  const body = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let current = "";
  for (let at = 0; at < body.length; at++) {
    const ch = body[at];
    if (ch === "\\" && body[at + 1] === "|") {
      current += "|";
      at++;
      continue;
    }
    if (ch === "|") {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

/** 写回时把内容里的 `|` 转义，否则再解析一次就多出一列。 */
export function escapeCell(cell: string): string {
  return cell.replace(/\|/g, "\\|");
}
