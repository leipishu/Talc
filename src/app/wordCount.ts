/** Word 口径的字数统计（已用一份真实 md 与其 Word 导出逐字符校验）。
 *
 *  Word 的「字数」= 中文字符和朝鲜语单词 + 非中文单词：
 *   - 中文字符和朝鲜语单词：每个「双字节（全角）字符」算一个词，汉字、全角
 *     引号、全角标点各算一个；破折号 `—` 是例外，两边都不计。
 *   - 非中文单词：连续的「单字节（半角）字符」算一个词，边界是空格或任意
 *     全角字符；半角标点也参与成词（`"PPT` 这类连引号算一个词）。
 *  所有统计都建立在「可见文本」之上——Markdown 标记与 HTML 标签一个字符都不计。
 *
 *  这里刻意不引用 CodeMirror / Lezer：`app/text.ts` 是笔记首屏的静态依赖，
 *  引入编辑器语法树会把约 100KB 的解析器拖进首屏，撞破 bundle 预算。
 *  纯字符串扫描足够覆盖 Markdown / HTML 与本项目特有的语法。 */

export interface WordStats {
  /** 字数：Word 口径，中文字符（含中文标点）+ 非中文单词 */
  words: number;
  /** 字数（不含标点）：只数汉字与英文/数字串 */
  wordsWithoutPunctuation: number;
  /** 可见字符数，含标点与空白 */
  charsIncludingPunctuation: number;
  /** 可见字符数，不含标点（含空白） */
  charsExcludingPunctuation: number;
  /** Word 的「字符数（计空格）」：不含换行 */
  charsWithSpaces: number;
  /** Word 的「字符数（不计空格）」：不含任何空白 */
  charsWithoutSpaces: number;
  /** Word 的「中文字符和朝鲜语单词」：汉字 + 中文标点 */
  chineseChars: number;
  /** 英文字符数 */
  englishChars: number;
  /** 数字及标点符号数 */
  numbersAndPunctuation: number;
  /** 非中文单词：连续的英文/数字串 */
  nonChineseWords: number;
  /** 含 HTML / Markdown 语法字符数：原文字符数（未剔除语法，仅作对照） */
  rawChars: number;
}

/** 中文汉字：基本区 + 扩展 A + 兼容表意文字 + 扩展 B..F。 */
const CHINESE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]|[\u{20000}-\u{2fa1f}]/u;
/** 全角（双字节）标点：全角 ASCII 区与 CJK 标点区，每个算一个中文词。
 *  注意中文弯引号 ""（U+201C/D）与破折号 — 在 Word 里按半角处理，不在此列。 */
const FULLWIDTH_PUNCT = /[\u3000-\u303f\uFF01-\uFF60\uFE10-\uFE1f\uFE30-\uFE4f]/u;
/** 破折号 Word 视作边界：不计入中文字符，也不参与非中文单词成词。 */
const DASH = 0x2014;
const ENGLISH = /[A-Za-z]/;
const DIGIT = /[0-9]/;
/** 标点与符号：Unicode P / S 两类，ASCII 的 + = $ ~ 等也落在 S 里。 */
const PUNCTUATION = /[\p{P}\p{S}]/u;

/** 判为 Word 的「双字节（全角）字符」：每个算一个中文词。 */
function isFullwidth(char: string): boolean {
  const code = char.charCodeAt(0);
  if (code === DASH) return false;
  if (CHINESE.test(char) || FULLWIDTH_PUNCT.test(char)) return true;
  // 假名、韩文、全角罗马/希腊等其它双字节文字
  return (
    (code >= 0x3040 && code <= 0x30ff) ||
    (code >= 0xac00 && code <= 0xd7af) ||
    (code >= 0x3400 && code <= 0x4dbf)
  );
}

/** 非中文单词的边界：空白、任意全角字符、破折号。 */
function isWordBoundary(char: string): boolean {
  return /\s/.test(char) || isFullwidth(char) || char.charCodeAt(0) === DASH;
}

function decodeEntity(text: string): string {
  const named: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
  };
  const match = /^&(#x[0-9a-f]+|#\d+|[a-z]+);$/i.exec(text);
  if (!match) return text;
  const body = match[1];
  if (!body.startsWith("#")) return named[body.toLowerCase()] ?? text;
  const hex = body[1] === "x" || body[1] === "X";
  const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return text;
  return String.fromCodePoint(code);
}

const ENTITY = /&(?:nbsp|amp|lt|gt|quot|apos|#x[0-9a-f]+|#\d+);/gi;

/** 行内语法：标记符号全部吃掉，只留可见文字。 */
function stripInline(line: string): string {
  let out = line;
  // 行内代码：反引号是语法，代码正文是内容
  out = out.replace(/(`+)([\s\S]*?)\1/g, "$2");
  // 嵌入图片不留字；双链只留别名；图片与链接只留可见文字，地址一律丢掉
  out = out.replace(/!\[\[[^\]]*\]\]/g, "");
  out = out.replace(
    /\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g,
    (_all, target: string, alias: string | undefined) => (alias ?? target ?? "").trim(),
  );
  out = out.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  out = out.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  out = out.replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1");
  // 脚注引用与提示块标记是语法
  out = out.replace(/\[\^[^\]]*\]/g, "");
  out = out.replace(/\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/gi, "");
  // 自动链接的尖括号、HTML 标签、实体
  out = out.replace(/<(https?:\/\/[^>]+)>/gi, "$1");
  out = out.replace(/<[^>]*>/g, "");
  out = out.replace(ENTITY, (entity) => decodeEntity(entity));
  // 转义把反斜杠吃掉，保留被转义的字符
  out = out.replace(/\\([\\`*_{}[\]()#+\-.!~])/g, "$1");
  // 强调标记：* 与 ~ 在 Markdown 正文里几乎总是语法；_ 只吃标记位置，
  // 保留 snake_case 这类词内下划线。表格管道同样是语法。
  out = out.replace(/\*/g, "").replace(/~/g, "").replace(/\|/g, "");
  out = out.replace(/(^|[^\w])_/g, "$1").replace(/_(?=$|[^\w])/g, "");
  return out;
}

/** 从 Markdown 源码里取出可见文本；所有 Markdown / HTML 语法字符都不在其中。 */
export function plainText(source: string): string {
  const noComments = source.replace(/<!--[\s\S]*?-->/g, "");
  let fence: string | null = null;
  const lines: string[] = [];

  for (const line of noComments.split("\n")) {
    const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (marker) {
      const kind = marker[1][0];
      if (!fence) {
        fence = kind;
        continue;
      }
      if (kind === fence) {
        fence = null;
        continue;
      }
    }
    // 围栏代码块：正文原样保留，里面的 [[...]] 不是链接
    if (fence) {
      lines.push(line);
      continue;
    }
    // 容器围栏与水平线 / setext 下划线
    if (/^\s{0,3}:{3,}/.test(line)) continue;
    if (/^\s{0,3}(?:(?:-\s*){3,}|=+\s*)$/.test(line)) continue;
    if (/^\s*\|?[\s:|-]*\|[\s:|-]*\s*$/.test(line) && line.includes("-")) continue;

    const heading = /^\s{0,3}#{1,6}\s+/.test(line);
    let body = line.replace(/^\s{0,3}#{1,6}\s+/, "");
    body = body.replace(/^\s{0,3}>\s?/, "");
    // 任务勾选框 `[x]` 与列表标记
    body = body.replace(/^(\s{0,3}(?:[-*+]|\d+[.)])\s+)\[[ xX]\]\s+/, "$1");
    body = body.replace(/^\s{0,3}(?:[-*+]|\d+[.)])\s+/, "");
    // 缩进代码块：去掉四空格缩进
    body = body.replace(/^(?: {4}|\t)/, "");
    // 行首空白是 Markdown 排版缩进，导出成 Word 时会被折叠，不计入可见文本
    body = body.replace(/^\s+/, "");
    lines.push(stripInline(body));
    // 标题在 Word 里独占一段，与正文之间不折叠成空格
    if (heading) lines.push("");
  }
  return lines.join("\n");
}

/** Word 导出把 Markdown 的软换行折成段落间的一个空格。相邻正文行补一个空格；
 *  空行只作段落分隔，标题后已插入空行，故不与正文相连。 */
function joinSoftBreaks(text: string): string {
  let joined = "";
  let prevHadText = false;
  for (const line of text.split("\n")) {
    const hasText = line.trim().length > 0;
    if (hasText && prevHadText) joined += " ";
    joined += line;
    prevHadText = hasText;
  }
  return joined;
}

interface Tally {
  han: number;
  chinesePunct: number;
  letters: number;
  digits: number;
  otherPunct: number;
  spaces: number;
  breaks: number;
  other: number;
  chineseChars: number;
  nonChineseWords: number;
}

/** 单字符归类：全角字符算一个中文词；破折号两边都不计；其余按半角统计。 */
function tallyChar(t: Tally, char: string): void {
  const full = char.charCodeAt(0) !== DASH && isFullwidth(char);
  if (full) {
    if (CHINESE.test(char)) t.han++;
    else t.chinesePunct++;
    t.chineseChars++;
  } else if (ENGLISH.test(char)) {
    t.letters++;
  } else if (DIGIT.test(char)) {
    t.digits++;
  } else if (PUNCTUATION.test(char)) {
    t.otherPunct++;
  } else if (char === "\n" || char === "\r") {
    t.breaks++;
  } else if (/\s/.test(char)) {
    t.spaces++;
  } else {
    t.other++;
  }
}

function countVisible(source: string): WordStats {
  const text = joinSoftBreaks(source);
  const t: Tally = {
    han: 0,
    chinesePunct: 0,
    letters: 0,
    digits: 0,
    otherPunct: 0,
    spaces: 0,
    breaks: 0,
    other: 0,
    chineseChars: 0,
    nonChineseWords: 0,
  };

  let inHalfWord = false;
  for (const char of text) {
    tallyChar(t, char);
    // 非中文单词：连续半角字符成一个词；空白、全角字符、破折号是边界。
    // 半角标点（含弯引号）也参与成词，与 Word 的断词一致。
    if (isWordBoundary(char)) {
      inHalfWord = false;
    } else if (!inHalfWord) {
      t.nonChineseWords++;
      inHalfWord = true;
    }
  }

  const { han, chinesePunct, letters, digits, otherPunct, spaces, breaks, other } = t;
  const { chineseChars, nonChineseWords } = t;
  const numbersAndPunctuation = digits + chinesePunct + otherPunct;
  const charsIncludingPunctuation =
    han + chinesePunct + letters + digits + otherPunct + spaces + breaks + other;
  const charsExcludingPunctuation = charsIncludingPunctuation - chinesePunct - otherPunct;

  return {
    words: chineseChars + nonChineseWords,
    wordsWithoutPunctuation: han + nonChineseWords,
    charsIncludingPunctuation,
    charsExcludingPunctuation,
    charsWithSpaces: charsIncludingPunctuation - breaks,
    charsWithoutSpaces: charsIncludingPunctuation - spaces - breaks,
    chineseChars,
    englishChars: letters,
    numbersAndPunctuation,
    nonChineseWords,
    rawChars: 0,
  };
}

let cachedSource: string | null = null;
let cachedStats: WordStats | null = null;

/** 完整统计结果。状态栏、详情弹窗、写作记录共用同一份缓存：
 *  同一篇正文在一次输入里只扫一遍。 */
export function wordStats(source: string): WordStats {
  if (source === cachedSource && cachedStats) return cachedStats;
  cachedSource = source;
  // rawChars 是原文字符数（含 Markdown / HTML 语法），与上面的可见文本口径不同，
  // 仅作为弹窗里的对照值，不参与任何字数计算。
  cachedStats = { ...countVisible(plainText(source)), rawChars: source.length };
  return cachedStats;
}

/** 只取字数时的快捷入口，供页脚与属性条使用。 */
export function wordCount(source: string): number {
  return wordStats(source).words;
}
