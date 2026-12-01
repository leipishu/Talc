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

function parseValue(raw: string): FieldValue {
  const v = raw.trim();
  if (v.startsWith("[") && v.endsWith("]")) {
    return v
      .slice(1, -1)
      .split(",")
      .map((s) => s.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean);
  }
  return v.replace(/^["']|["']$/g, "");
}

export function parseFields(inner: string): Field[] {
  const out: Field[] = [];
  for (const line of inner.split(/\r?\n/)) {
    const m = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (m) out.push({ key: m[1], value: parseValue(m[2]) });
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

/** Replace one key's value, keeping the rest of the block byte-identical. */
export function patchField(inner: string, key: string, value: FieldValue): string {
  const lines = inner.split(/\r?\n/);
  const re = new RegExp(`^(\\s*${key}\\s*:)(\\s*)(.*)$`);

  for (let i = 0; i < lines.length; i++) {
    const m = re.exec(lines[i]);
    if (m) {
      lines[i] = `${m[1]}${m[2] || " "}${formatValue(value)}`;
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

export function readField(src: string, key: string): FieldValue | undefined {
  const fm = splitFrontMatter(src);
  if (!fm.present) return undefined;
  return parseFields(fm.inner).find((field) => field.key === key)?.value;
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
