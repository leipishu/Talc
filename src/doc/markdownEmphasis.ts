/** 放宽 lezer 默认强调 / 删除线解析器的标点相邻规则。
 *
 *  CommonMark 要求闭合标记前面是标点、后面紧跟文字时不能闭合，于是
 *  `**《标题》**说`、`**“引号”**说`、`**你好。**世界` 会解析失败，标记还会被错误配对。
 *  这里不重写定界符配对：仍然调用 lezer 自带的 Emphasis / Strikethrough 解析器生成定界符，
 *  只把它们的 `side` 补上"标点相邻也允许开合"的位。多字符标记（`***` 等）的嵌套与收缩
 *  仍由 lezer 原算法处理，因此不会出现重叠区间；空白规则与下划线词内规则保持不变。 */

import type * as LangMarkdown from "@codemirror/lang-markdown";

type MarkdownExtensions = NonNullable<
  NonNullable<Parameters<typeof LangMarkdown.markdown>[0]>["extensions"]
>;

const PUNCT = /[\p{P}\p{S}]/u;
const SPACE = /\s|^$/;

interface Delimiter {
  side: number;
}

interface InlineCtx {
  char(pos: number): number;
  slice(from: number, to: number): string;
  offset: number;
  end: number;
  parts: Delimiter[];
  parser: {
    inlineNames: string[];
    inlineParsers: ((cx: InlineCtx, next: number, pos: number) => number)[];
  };
}

function runEnd(cx: InlineCtx, start: number, next: number): number {
  let pos = start + 1;
  while (cx.char(pos) === next) pos += 1;
  return pos;
}

function defaultParser(cx: InlineCtx, name: string) {
  const index = cx.parser.inlineNames.indexOf(name);
  return index < 0 ? null : (cx.parser.inlineParsers[index] ?? null);
}

/** 跳过空白找前一个 / 后一个非空白字符：`*《书名》 *` 这类写法里空格紧贴标记，
 *  但空格另一侧是标点，按中文标点的习惯仍允许开合。 */
function nonSpaceBefore(cx: InlineCtx, start: number): string {
  let pos = start - 1;
  while (pos >= cx.offset && SPACE.test(cx.slice(pos, pos + 1))) pos -= 1;
  return pos >= cx.offset ? cx.slice(pos, pos + 1) : "";
}

function nonSpaceAfter(cx: InlineCtx, end: number): string {
  let pos = end;
  while (pos < cx.end && SPACE.test(cx.slice(pos, pos + 1))) pos += 1;
  return pos < cx.end ? cx.slice(pos, pos + 1) : "";
}

function starBits(
  cx: InlineCtx,
  start: number,
  end: number,
  sBefore: boolean,
  sAfter: boolean,
): number {
  const openOk = !sAfter || PUNCT.test(nonSpaceAfter(cx, end));
  const closeOk = !sBefore || PUNCT.test(nonSpaceBefore(cx, start));
  return (openOk ? 1 : 0) | (closeOk ? 2 : 0);
}

function underscoreBits(
  sBefore: boolean,
  sAfter: boolean,
  pBefore: boolean,
  pAfter: boolean,
): number {
  const openOk = pAfter && !sAfter;
  const closeOk = pBefore && !sBefore;
  return (openOk ? 1 : 0) | (closeOk ? 2 : 0);
}

function relax(cx: InlineCtx, next: number, start: number): number {
  const name = next === 126 ? "Strikethrough" : "Emphasis";
  const parse = defaultParser(cx, name);
  if (!parse) return -1;
  const end = runEnd(cx, start, next);
  const before = cx.slice(start - 1, start);
  const after = cx.slice(end, end + 1);
  const sBefore = SPACE.test(before);
  const sAfter = SPACE.test(after);
  const result = parse(cx, next, start);
  if (result < 0) return result;
  const part = cx.parts[cx.parts.length - 1];
  if (!part || typeof part.side !== "number") return result;
  const add =
    next === 42 || next === 126
      ? starBits(cx, start, end, sBefore, sAfter)
      : underscoreBits(sBefore, sAfter, PUNCT.test(before), PUNCT.test(after));
  part.side |= add;
  return result;
}

const extension = {
  parseInline: [
    {
      name: "TalcRelaxedEmphasis",
      before: "Emphasis",
      parse(cx: InlineCtx, next: number, pos: number): number {
        if (next !== 42 && next !== 95 && next !== 126) return -1;
        return relax(cx, next, pos);
      },
    },
  ],
};

export const relaxedEmphasis = extension as unknown as MarkdownExtensions;
