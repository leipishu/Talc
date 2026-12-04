/** Front-matter reading and surgical patching.
 *  Never re-serialises the block: only the edited scalar is rewritten, so
 *  comments, key order and quoting survive. */

export interface FrontMatter {
  present: boolean;
  /** inner YAML between the delimiters */
  inner: string;
  /** raw block including delimiters */
  raw: string;
  /** document body after the block */
  body: string;
  /** offset where the block ends (0 when absent) */
  end: number;
}

const DELIM = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/** 单条缓存：属性面板一次渲染要读七八个字段，每次都从头正则扫全文太浪费。 */
let cachedSource: string | null = null;
let cachedSplit: FrontMatter | null = null;
let cachedFields: Field[] | null = null;

export function splitFrontMatter(src: string): FrontMatter {
  if (src === cachedSource && cachedSplit) return cachedSplit;

  const m = DELIM.exec(src);
  const result: FrontMatter = m
    ? {
        present: true,
        inner: m[1],
        raw: m[0],
        body: src.slice(m[0].length),
        end: m[0].length,
      }
    : { present: false, inner: "", raw: "", body: src, end: 0 };

  cachedSource = src;
  cachedSplit = result;
  cachedFields = null;
  return result;
}

export type FieldValue = string | string[];

export interface Field {
  key: string;
  value: FieldValue;
}

function unquote(raw: string): string {
  return raw.trim().replace(/^["']|["']$/g, "");
}

function parseValue(raw: string): FieldValue {
  const v = raw.trim();
  if (v.startsWith("[") && v.endsWith("]")) {
    return v
      .slice(1, -1)
      .split(",")
      .map((s) => unquote(s))
      .filter(Boolean);
  }
  return unquote(v);
}

/** 字段名不只 ASCII：`自定义键: 值` 在中文笔记里很常见。
 *  排除 `-`（块列表项）与 `#`（注释），其余到第一个冒号为止都算键。 */
const KEY_LINE = /^\s*([^\s#-][^:]*?)\s*:\s*(.*)$/;

/** 把键转义成能塞进 RegExp 的字面量：键里可能有 `.`、`(` 之类的字符。 */
function escapeKey(key: string): string {
  return key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 支持两种写法：`tags: [a, b]` 与 `tags:` 后面跟一组 `- a`。
 *  Hugo / Hexo 的模板默认吐块列表，只认行内写法的话面板里会显示成空值。 */
export function parseFields(inner: string): Field[] {
  const lines = inner.split(/\r?\n/);
  const out: Field[] = [];

  for (let i = 0; i < lines.length; i++) {
    const m = KEY_LINE.exec(lines[i]);
    if (!m) continue;

    if (m[2].trim() === "") {
      const items: string[] = [];
      let next = i + 1;
      while (next < lines.length) {
        const item = /^\s*-\s+(.*)$/.exec(lines[next]);
        if (!item) break;
        items.push(unquote(item[1]));
        next++;
      }
      if (items.length > 0) {
        out.push({ key: m[1], value: items });
        i = next - 1;
        continue;
      }
    }

    out.push({ key: m[1], value: parseValue(m[2]) });
  }
  return out;
}

/** 读当前文档的全部字段，命中缓存时不重新解析。 */
export function fieldsOf(src: string): Field[] {
  const front = splitFrontMatter(src);
  if (!front.present) return [];
  if (cachedFields) return cachedFields;
  cachedFields = parseFields(front.inner);
  return cachedFields;
}

function formatValue(value: FieldValue): string {
  if (Array.isArray(value)) return `[${value.join(", ")}]`;
  return value;
}

/** 这个键在块里占几行：普通字段一行，块列表要把后面的 `- item` 一起吃掉。 */
function blockSpan(lines: string[], start: number): number {
  const head = KEY_LINE.exec(lines[start]);
  if (!head || head[1].trim() !== "") return 1;
  let end = start + 1;
  while (end < lines.length && /^\s*-\s+/.test(lines[end])) end++;
  return end - start;
}

/** Replace one key's value, keeping the rest of the block byte-identical. */
export function patchField(inner: string, key: string, value: FieldValue): string {
  const lines = inner.split(/\r?\n/);
  const re = new RegExp(`^(\\s*${escapeKey(key)}\\s*:)(\\s*)(.*)$`);

  for (let i = 0; i < lines.length; i++) {
    const m = re.exec(lines[i]);
    if (m) {
      const span = blockSpan(lines, i);
      lines.splice(i, span, `${m[1]}${m[2] || " "}${formatValue(value)}`);
      return lines.join("\n");
    }
  }

  lines.push(`${key}: ${formatValue(value)}`);
  return lines.join("\n");
}

export function setField(src: string, key: string, value: FieldValue): string {
  const fm = splitFrontMatter(src);
  if (!fm.present) return src;
  return `---\n${patchField(fm.inner, key, value)}\n---\n${fm.body}`;
}

/** 删掉一个键（含它的块列表项），其余行原样保留。 */
export function removeField(src: string, key: string): string {
  const fm = splitFrontMatter(src);
  if (!fm.present) return src;

  const lines = fm.inner.split(/\r?\n/);
  const re = new RegExp(`^\\s*${escapeKey(key)}\\s*:`);
  const kept: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    if (!re.test(lines[i])) {
      kept.push(lines[i]);
      continue;
    }
    i += blockSpan(lines, i) - 1;
  }

  return `---\n${kept.join("\n")}\n---\n${fm.body}`;
}

/** 读单个字段。走 fieldsOf 的单条缓存：属性条一次渲染要读七八个键，
 *  每次都重新解析一遍 front-matter 是纯浪费。 */
export function readField(src: string, key: string): FieldValue | undefined {
  return fieldsOf(src).find((field) => field.key === key)?.value;
}

export function readText(src: string, key: string): string {
  const value = readField(src, key);
  return typeof value === "string" ? value : "";
}

export function readList(src: string, key: string): string[] {
  const value = readField(src, key);
  if (Array.isArray(value)) return value;
  return typeof value === "string" && value ? [value] : [];
}

/** `2026-11-30 19:50` ⇄ `2026-11-30T19:50` */
export function toInputValue(v: string): string {
  return v.trim().replace(" ", "T").slice(0, 16);
}

export function fromInputValue(v: string): string {
  return v.replace("T", " ").slice(0, 16);
}

const STAMP = /(\d{4})[-/.\s](\d{1,2})[-/.\s](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{1,2}))?/;

/** 把手上能见到的日期写法统一成 `YYYY-MM-DD HH:mm`。
 *  认不出来就原样退回，绝不替用户瞎猜一个日期。 */
export function normalizeStamp(raw: string): string {
  const text = raw.trim();
  if (!text) return "";
  const m = STAMP.exec(text);
  if (!m) return text;

  const pad = (n: number) => String(n).padStart(2, "0");
  const month = Math.min(12, Math.max(1, Number(m[2])));
  const day = Math.min(31, Math.max(1, Number(m[3])));
  const hour = m[4] === undefined ? 0 : Math.min(23, Number(m[4]));
  const minute = m[5] === undefined ? 0 : Math.min(59, Number(m[5]));

  return `${m[1]}-${pad(month)}-${pad(day)} ${pad(hour)}:${pad(minute)}`;
}

export function nowStamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const LASTMOD_KEYS = ["lastmod", "lastUpdated", "updated", "updatedDate"];

/** Refresh whichever "last updated" field the site already uses.
 *  Callers must only invoke this when the body actually changed, otherwise every
 *  save would create a pointless commit. */
export function touchLastmod(src: string): string {
  const key = LASTMOD_KEYS.find((candidate) => readField(src, candidate) !== undefined);
  return key ? setField(src, key, nowStamp()) : src;
}
