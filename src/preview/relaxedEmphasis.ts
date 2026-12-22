import type { MarkdownIt } from "markdown-it";

/** markdown-it 的 `scanDelims` 按 CommonMark 的标点规则判断定界符能否开合：
 *  闭合标记前面是标点（书名号、引号、括号、句读）、后面紧跟文字时不能闭合，
 *  于是 `**《标题》**说` 会原样显示成带星号的文本。这里只放宽"标点相邻"这一条，
 *  空白规则保持不变（`a * b * c` 仍不是强调）；`_` 不在这里放宽，避免词内误判。 */

const PUNCT = /[\p{P}\p{S}]/u;

function isSpace(code: number): boolean {
  if (code >= 8192 && code <= 8202) return true;
  switch (code) {
    case 9:
    case 10:
    case 11:
    case 12:
    case 13:
    case 32:
    case 160:
    case 5760:
    case 8239:
    case 8287:
    case 12288:
      return true;
    default:
      return false;
  }
}

interface Scan {
  can_open: boolean;
  can_close: boolean;
  length: number;
}

interface InlineState {
  src: string;
  posMax: number;
  scanDelims(start: number, canSplitWord: boolean): Scan;
}

type InlineStateCtor = new (...args: never[]) => InlineState;

function nonSpaceAfter(src: string, pos: number, max: number): string {
  let at = pos;
  while (at < max && isSpace(src.charCodeAt(at))) at += 1;
  return at < max ? src.charAt(at) : "";
}

function nonSpaceBefore(src: string, pos: number): string {
  let at = pos;
  while (at >= 0 && isSpace(src.charCodeAt(at))) at -= 1;
  return at >= 0 ? src.charAt(at) : "";
}

function relaxUnderscore(
  src: string,
  start: number,
  length: number,
  max: number,
  scanned: Scan,
): void {
  const afterPos = start + length;
  const afterCode = afterPos < max ? src.charCodeAt(afterPos) : 32;
  const beforeCode = start === 0 ? 32 : src.charCodeAt(start - 1);
  const afterChar = afterPos < max ? src.charAt(afterPos) : "";
  const beforeChar = start > 0 ? src.charAt(start - 1) : "";
  if (!isSpace(afterCode) && PUNCT.test(afterChar)) scanned.can_open = true;
  if (!isSpace(beforeCode) && PUNCT.test(beforeChar)) scanned.can_close = true;
}

function relaxStar(src: string, start: number, length: number, max: number, scanned: Scan): void {
  const before = start === 0 ? 32 : src.charCodeAt(start - 1);
  const afterPos = start + length;
  const after = afterPos < max ? src.charCodeAt(afterPos) : 32;
  if (!isSpace(after) || PUNCT.test(nonSpaceAfter(src, afterPos, max))) scanned.can_open = true;
  if (!isSpace(before) || PUNCT.test(nonSpaceBefore(src, start - 1))) scanned.can_close = true;
}

export function installRelaxedEmphasis(md: MarkdownIt): void {
  const Base = md.inline.State as unknown as InlineStateCtor | undefined;
  if (!Base) return;
  md.inline.State = class extends Base {
    override scanDelims(start: number, canSplitWord: boolean): Scan {
      const scanned = super.scanDelims(start, canSplitWord);
      const marker = this.src.charCodeAt(start);
      if (marker === 95) {
        // 下划线只在标点紧邻时放宽（与编辑器解析器一致），词内 `foo_bar_baz` 不受影响
        relaxUnderscore(this.src, start, scanned.length, this.posMax, scanned);
        return scanned;
      }
      if (marker === 42 || marker === 126) {
        relaxStar(this.src, start, scanned.length, this.posMax, scanned);
      }
      return scanned;
    }
  } as unknown as typeof md.inline.State;
}
