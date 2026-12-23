import type { DiffFile, DiffHunk, DiffLine, StructuredDiff } from "../../ipc";

/** 词级差异的一段：`mark` 表示这一段在另一侧不存在。 */
export interface Seg {
  text: string;
  mark: boolean;
}

export interface UnifiedRow {
  t: "hunk" | "line";
  /** hunk 行的原文（含 `@@`） */
  header?: string;
  /** hunk 行在文件里的序号（从 0 起），逐块暂存时用 */
  hunk?: number;
  kind?: DiffLine["kind"];
  old?: number | null;
  new?: number | null;
  text?: string;
  segs?: Seg[];
}

export interface SplitCell {
  kind: DiffLine["kind"] | "gap";
  no: number | null;
  text: string;
  segs?: Seg[];
}

export interface SplitRow {
  t: "hunk" | "pair";
  header?: string;
  /** hunk 行在文件里的序号（从 0 起），逐块暂存时用 */
  hunk?: number;
  left?: SplitCell;
  right?: SplitCell;
}

/** 差异行高：与源码模式一致（13.5px × 1.9 行高 ≈ 26px）。 */
export const ROW_H = 26;

const MAX_TOKENS = 160;

/** 保留分隔符的分词：空白、单词、单字符标点各成一段。
 *  中文没有空格，逐字切分反而更容易对齐。 */
function tokenize(text: string): string[] {
  return text.match(/\s+|[A-Za-z0-9_]+|[^\s]/g) ?? [];
}

function merge(segs: Seg[]): Seg[] {
  const out: Seg[] = [];
  for (const seg of segs) {
    const last = out[out.length - 1];
    if (last && last.mark === seg.mark) last.text += seg.text;
    else out.push({ ...seg });
  }
  return out;
}

/** 最长公共子序列，返回每一侧要标记为"改动"的 token 下标集合。 */
function diffTokens(a: string[], b: string[]): { skipA: Set<number>; skipB: Set<number> } {
  const skipA = new Set<number>();
  const skipB = new Set<number>();
  const n = a.length;
  const m = b.length;

  // 二维 LCS 表。规模已经由 MAX_TOKENS 限死，最坏 160×160。
  const table: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i][j] =
        a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }

  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      skipA.add(i++);
    } else {
      skipB.add(j++);
    }
  }
  while (i < n) skipA.add(i++);
  while (j < m) skipB.add(j++);
  return { skipA, skipB };
}

function segments(tokens: string[], skip: Set<number>): Seg[] {
  return merge(tokens.map((text, index) => ({ text, mark: skip.has(index) })));
}

/** 给一对删/增行算词级差异；太长就放弃，整行高亮已经够用。 */
export function wordDiff(a: string, b: string): { left: Seg[]; right: Seg[] } | null {
  const left = tokenize(a);
  const right = tokenize(b);
  if (left.length > MAX_TOKENS || right.length > MAX_TOKENS) return null;
  if (left.length === 0 || right.length === 0) return null;

  const { skipA, skipB } = diffTokens(left, right);
  return { left: segments(left, skipA), right: segments(right, skipB) };
}

interface Run {
  dels: number[];
  adds: number[];
}

/** 把 hunk 拆成"一段连续的删 + 一段连续的增"。
 *  git 的 hunk 里删永远排在增前面，配对时按下标一一对应。 */
function runs(lines: DiffLine[]): Run[] {
  const out: Run[] = [];
  let index = 0;
  while (index < lines.length) {
    if (lines[index].kind === "ctx") {
      index++;
      continue;
    }
    const run: Run = { dels: [], adds: [] };
    while (index < lines.length && lines[index].kind === "del") run.dels.push(index++);
    while (index < lines.length && lines[index].kind === "add") run.adds.push(index++);
    if (run.dels.length > 0 || run.adds.length > 0) out.push(run);
  }
  return out;
}

/** 行下标 → 词级片段。同一个 hunk 的两种视图共用这份结果。 */
function annotations(hunk: DiffHunk): Map<number, Seg[]> {
  const out = new Map<number, Seg[]>();
  for (const run of runs(hunk.lines)) {
    const pairs = Math.min(run.dels.length, run.adds.length);
    for (let index = 0; index < pairs; index++) {
      const del = hunk.lines[run.dels[index]];
      const add = hunk.lines[run.adds[index]];
      const diff = wordDiff(del.text, add.text);
      if (!diff) continue;
      out.set(run.dels[index], diff.left);
      out.set(run.adds[index], diff.right);
    }
  }
  return out;
}

function hunkHeader(hunk: DiffHunk): string {
  const section = hunk.section ? ` ${hunk.section}` : "";
  return `@@ -${hunk.old_start},${hunk.old_lines} +${hunk.new_start},${hunk.new_lines} @@${section}`;
}

export function buildUnified(file: DiffFile): UnifiedRow[] {
  const out: UnifiedRow[] = [];
  for (const [hunkIndex, hunk] of file.hunks.entries()) {
    out.push({ t: "hunk", header: hunkHeader(hunk), hunk: hunkIndex });
    const marks = annotations(hunk);
    for (const [index, line] of hunk.lines.entries()) {
      out.push({
        t: "line",
        kind: line.kind,
        old: line.old,
        new: line.new,
        text: line.text,
        segs: marks.get(index),
      });
    }
  }
  return out;
}

export function buildSplit(file: DiffFile): SplitRow[] {
  const out: SplitRow[] = [];
  for (const [hunkIndex, hunk] of file.hunks.entries()) {
    out.push({ t: "hunk", header: hunkHeader(hunk), hunk: hunkIndex });
    const marks = annotations(hunk);
    const byIndex = new Map<number, Seg[]>(marks);
    let index = 0;

    const cell = (lineIndex: number): SplitCell => {
      const line = hunk.lines[lineIndex];
      return {
        kind: line.kind,
        no: line.kind === "del" ? line.old : line.new,
        text: line.text,
        segs: byIndex.get(lineIndex),
      };
    };

    while (index < hunk.lines.length) {
      const line = hunk.lines[index];
      if (line.kind === "ctx") {
        out.push({
          t: "pair",
          left: { kind: "ctx", no: line.old, text: line.text },
          right: { kind: "ctx", no: line.new, text: line.text },
        });
        index++;
        continue;
      }

      const dels: number[] = [];
      const adds: number[] = [];
      while (index < hunk.lines.length && hunk.lines[index].kind === "del") dels.push(index++);
      while (index < hunk.lines.length && hunk.lines[index].kind === "add") adds.push(index++);

      const rows = Math.max(dels.length, adds.length);
      for (let offset = 0; offset < rows; offset++) {
        const del = dels[offset];
        const add = adds[offset];
        out.push({
          t: "pair",
          left: del === undefined ? { kind: "gap", no: null, text: "" } : cell(del),
          right: add === undefined ? { kind: "gap", no: null, text: "" } : cell(add),
        });
      }
    }
  }
  return out;
}

/** 多文件 diff 里默认打开哪个文件：优先第一个有内容的。 */
export function firstUsefulFile(diff: StructuredDiff): number {
  const index = diff.files.findIndex((file) => !file.binary && file.hunks.length > 0);
  return index >= 0 ? index : 0;
}
