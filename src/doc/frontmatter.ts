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

export function splitFrontMatter(src: string): FrontMatter {
  const m = DELIM.exec(src);
  if (!m) return { present: false, inner: "", raw: "", body: src, end: 0 };
  return {
    present: true,
    inner: m[1],
    raw: m[0],
    body: src.slice(m[0].length),
    end: m[0].length,
  };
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
