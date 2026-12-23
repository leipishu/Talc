export interface FrontMatter {
  raw: string;
  body: string;
  fields: Record<string, string>;
  lists: Record<string, string[]>;
  present: boolean;
  lineOffset: number;
}

function splitList(value: string): string[] {
  return value
    .replace(/^\[/, "")
    .replace(/\]$/, "")
    .split(",")
    .map((item) => item.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean);
}

export function parseFront(text: string): FrontMatter {
  const normalized = text.replace(/\r\n/g, "\n");
  const match = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(normalized);
  const fields: Record<string, string> = {};
  const lists: Record<string, string[]> = {};
  if (!match) {
    return { raw: "", body: normalized, fields, lists, present: false, lineOffset: 0 };
  }
  for (const line of (match[1] ?? "").split("\n")) {
    const at = line.indexOf(":");
    if (at <= 0 || line.startsWith(" ") || line.startsWith("\t")) continue;
    const key = line.slice(0, at).trim();
    const value = line
      .slice(at + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    fields[key] = value;
    if (value.startsWith("[") && value.endsWith("]")) lists[key] = splitList(value);
  }
  return {
    raw: match[1] ?? "",
    body: normalized.slice(match[0].length),
    fields,
    lists,
    present: true,
    lineOffset: match[0].split("\n").length - 1,
  };
}

export function bodyTags(front: FrontMatter, body: string): string[] {
  const tags = [...(front.lists.tags ?? (front.fields.tags ? splitList(front.fields.tags) : []))];
  const withoutCode = body
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`[^`]*`/g, "")
    .replace(/!?\[\[[^\]]*\]\]/g, "");
  const matches = withoutCode.matchAll(/(?:^|\s)#([\p{L}\p{N}_/-]+)/gu);
  for (const item of matches) {
    const tag = item[1] ?? "";
    if (tag && !tags.includes(tag)) tags.push(tag);
  }
  return tags.map((tag) => tag.replace(/^#/, ""));
}

export function replaceFrontField(text: string, key: string, value: string): string {
  const front = parseFront(text);
  if (!front.present) return `---\n${key}: ${value}\n---\n\n${text}`;
  const pattern = new RegExp(`^(${key}:\\s*).*$`, "m");
  const nextRaw = pattern.test(front.raw)
    ? front.raw.replace(pattern, `$1${value}`)
    : `${front.raw}\n${key}: ${value}`;
  return text.replace(/^---\r?\n[\s\S]*?\r?\n---/, `---\n${nextRaw}\n---`);
}

export interface LineDiffResult {
  lines: { kind: "ctx" | "add" | "del"; old: number | null; new: number | null; text: string }[];
  add: number;
  del: number;
}

function buildLcsTable(a: string[], b: string[]): Int32Array {
  const width = b.length + 1;
  const dp = new Int32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      dp[i * width + j] =
        a[i] === b[j]
          ? (dp[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(dp[(i + 1) * width + j] ?? 0, dp[i * width + j + 1] ?? 0);
    }
  }
  return dp;
}

function traceLcs(a: string[], b: string[], dp: Int32Array): LineDiffResult {
  const width = b.length + 1;
  const out: LineDiffResult = { lines: [], add: 0, del: 0 };
  let i = 0;
  let j = 0;
  let oldNo = 1;
  let newNo = 1;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      out.lines.push({ kind: "ctx", old: oldNo++, new: newNo++, text: a[i] ?? "" });
      i += 1;
      j += 1;
    } else if (
      i < a.length &&
      (j >= b.length || (dp[(i + 1) * width + j] ?? 0) >= (dp[i * width + j + 1] ?? 0))
    ) {
      out.lines.push({ kind: "del", old: oldNo++, new: null, text: a[i] ?? "" });
      out.del += 1;
      i += 1;
    } else {
      out.lines.push({ kind: "add", old: null, new: newNo++, text: b[j] ?? "" });
      out.add += 1;
      j += 1;
    }
  }
  return out;
}

/** 简化版 LCS 行级 diff：示例文件都在几百行内，O(n*m) 足够快。 */
export function diffLines(before: string, after: string): LineDiffResult {
  const a = before.replace(/\r\n/g, "\n").split("\n");
  const b = after.replace(/\r\n/g, "\n").split("\n");
  if (a.length > 500 || b.length > 500) return coarseDiff(a, b);
  return traceLcs(a, b, buildLcsTable(a, b));
}

function coarseDiff(a: string[], b: string[]): LineDiffResult {
  const lines = [
    ...a.map((text, idx) => ({ kind: "del" as const, old: idx + 1, new: null, text })),
    ...b.map((text, idx) => ({ kind: "add" as const, old: null, new: idx + 1, text })),
  ];
  return { lines, add: b.length, del: a.length };
}
