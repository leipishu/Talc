/** 源码模式要画的三类行：新增、修改、删除位置。
 *
 *  行号一律按「新文件」（编辑器里的当前文本）算。删除行在新文件里没有行号，
 *  只能标在它发生的位置——也就是删除点之后的那一行。
 *
 *  这里只做「基线 → 当前文本」的行级比对。基线是 index 里那一份，由
 *  `git_file_baseline` 取一次；之后每敲一个字都在渲染进程里重算，
 *  不走 IPC、也不等保存（依据见 docs/adr/0008）。 */
export interface GitMarks {
  added: ReadonlySet<number>;
  modified: ReadonlySet<number>;
  deleted: ReadonlySet<number>;
  /** 删除点对应的原文（多行用 `\n` 连起来）：点一下红点摊开看的就是它。 */
  removed: ReadonlyMap<number, string>;
}

export const emptyMarks: GitMarks = {
  added: new Set(),
  modified: new Set(),
  deleted: new Set(),
  removed: new Map(),
};

/** 构建期用的是可写集合；对外只暴露只读的那一版。 */
interface MutableMarks {
  added: Set<number>;
  modified: Set<number>;
  deleted: Set<number>;
  removed: Map<number, string>;
}

/** 文档超过这么多行就不画行标：逐行比对按行数线性涨，几百行的差值在 6px
 *  的槽里本来也看不出精度。 */
export const MAX_DIFF_LINES = 20000;

/** 一次比对的工作量上限。超出就退回「整段算改过」——一次大重构不需要逐行
 *  精度，但每敲一个字跑一遍平方级的回溯是不行的。 */
const MAX_WORK = 200_000;

const EQ = 0;
const DEL = 1;
const INS = 2;

/** 去掉相同前后缀之后，两边各自还剩哪一段。 */
interface Span {
  aFrom: number;
  aTo: number;
  bFrom: number;
  bTo: number;
}

/** 两份文本的行级差异，折成行号集合。 */
export function diffMarks(base: readonly string[], next: readonly string[]): GitMarks {
  const marks: MutableMarks = {
    added: new Set(),
    modified: new Set(),
    deleted: new Set(),
    removed: new Map(),
  };
  const { added, modified, deleted, removed } = marks;

  if (base.length === 0) {
    for (let i = 0; i < next.length; i++) added.add(i + 1);
    return marks;
  }
  if (next.length === 0) {
    deleted.add(1);
    removed.set(1, base.join("\n"));
    return marks;
  }

  const span = changedSpan(base, next);
  if (span.aTo === span.aFrom) {
    for (let i = span.bFrom; i < span.bTo; i++) added.add(i + 1);
    return marks;
  }
  if (span.bTo === span.bFrom) {
    const at = clamp(span.bFrom + 1, next.length);
    deleted.add(at);
    removed.set(at, base.slice(span.aFrom, span.aTo).join("\n"));
    return marks;
  }

  const ops = script(base, next, span);
  if (!ops) {
    // 改动太大：整段按「改过」处理，不给逐行的假精度；删得更多时点落在段末
    for (let i = span.bFrom; i < span.bTo; i++) modified.add(i + 1);
    if (span.aTo - span.aFrom > span.bTo - span.bFrom) {
      const at = clamp(span.bTo, next.length);
      deleted.add(at);
      removed.set(at, base.slice(span.aFrom, span.aTo).join("\n"));
    }
    return marks;
  }
  fold(ops, span, next.length, base, marks);
  return marks;
}

/** 两组标记是否一致。一致就让调用方保留旧对象：行号槽按对象身份判断要不要重画。 */
export function sameMarks(left: GitMarks, right: GitMarks): boolean {
  return (
    sameSet(left.added, right.added) &&
    sameSet(left.modified, right.modified) &&
    sameSet(left.deleted, right.deleted) &&
    sameRemoved(left.removed, right.removed)
  );
}

/** 删除原文已经连成字符串，比较就是一次字符串比较，不用再拆数组。 */
function sameRemoved(
  left: ReadonlyMap<number, string>,
  right: ReadonlyMap<number, string>,
): boolean {
  if (left === right) return true;
  if (left.size !== right.size) return false;
  for (const [line, text] of left) if (right.get(line) !== text) return false;
  return true;
}

function sameSet(left: ReadonlySet<number>, right: ReadonlySet<number>): boolean {
  if (left === right) return true;
  if (left.size !== right.size) return false;
  for (const value of left) if (!right.has(value)) return false;
  return true;
}

const clamp = (line: number, last: number): number => Math.min(Math.max(line, 1), last);

/** 一次本地编辑之后，只有中间那几行不同；前后缀剪掉能把比对压到几乎为零。 */
function changedSpan(base: readonly string[], next: readonly string[]): Span {
  const shortest = Math.min(base.length, next.length);
  let head = 0;
  while (head < shortest && base[head] === next[head]) head++;
  let tail = 0;
  while (tail < shortest - head && base[base.length - 1 - tail] === next[next.length - 1 - tail]) {
    tail++;
  }
  return {
    aFrom: head,
    aTo: base.length - tail,
    bFrom: head,
    bTo: next.length - tail,
  };
}

/** Myers 的最短编辑脚本，只跑中间那一段。`null` = 工作量超预算。 */
function script(base: readonly string[], next: readonly string[], span: Span): number[] | null {
  const n = span.aTo - span.aFrom;
  const m = span.bTo - span.bFrom;
  const max = n + m;
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  // 每层只留 [-d-1, d+1] 这一窗：整份 V 存下来是 D×(n+m) 的占用
  const trace: Int32Array[] = [];
  let found = -1;
  let work = 0;

  for (let d = 0; d <= max && found < 0; d++) {
    trace.push(v.slice(offset - d - 1, offset + d + 2));
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]);
      let x = down ? v[offset + k + 1] : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && base[span.aFrom + x] === next[span.bFrom + y]) {
        x++;
        y++;
        work++;
      }
      v[offset + k] = x;
      work++;
      if (work > MAX_WORK) return null;
      if (x >= n && y >= m) {
        found = d;
        break;
      }
    }
  }
  if (found < 0) return null;
  return walk(trace, found, n, m);
}

/** 从最后一层 V 往回走，得到从前往后的编辑序列。 */
function walk(trace: Int32Array[], last: number, n: number, m: number): number[] {
  const ops: number[] = [];
  let x = n;
  let y = m;

  for (let d = last; d > 0; d--) {
    const v = trace[d];
    const k = x - y;
    const down = k === -d || (k !== d && v[k + d] < v[k + d + 2]);
    const prevK = down ? k + 1 : k - 1;
    const prevX = v[prevK + d + 1];
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      ops.push(EQ);
      x--;
      y--;
    }
    if (x === prevX) {
      ops.push(INS);
      y--;
    } else {
      ops.push(DEL);
      x--;
    }
    x = prevX;
    y = prevY;
  }
  // 走到 d=0 时剩下的都是开头对齐的行
  while (x > 0) {
    ops.push(EQ);
    x--;
  }
  return ops.reverse();
}

/** 把编辑序列折成标记。
 *
 *  只有插入的段算新增；有删有插算修改——一行改一行就是「蓝条」，
 *  不再额外点一个删除点（那正是「改一行却冒出红点」的来源）。
 *  纯删除、或者删得比插得多，才在删除点之后标一个点，并把删掉的原文记下来。 */
function fold(
  ops: readonly number[],
  span: Span,
  lineCount: number,
  base: readonly string[],
  marks: MutableMarks,
): void {
  let ai = span.aFrom;
  let bi = span.bFrom;
  let i = 0;

  while (i < ops.length) {
    if (ops[i] === EQ) {
      i++;
      ai++;
      bi++;
      continue;
    }
    const start = bi;
    const from = ai;
    let del = 0;
    let ins = 0;
    while (i < ops.length && ops[i] !== EQ) {
      if (ops[i] === DEL) {
        del++;
        ai++;
      } else {
        ins++;
        bi++;
      }
      i++;
    }
    for (let k = 0; k < ins; k++) {
      (del > 0 ? marks.modified : marks.added).add(clamp(start + k + 1, lineCount));
    }
    if (del > ins) {
      // 删得比插得多：点落在这一段自己的最后一行；纯删除没有自己的一行，
      // 就落在删除点之后那一行。绝不往没动过的行上放标记。
      const at = clamp(ins > 0 ? start + ins : start + 1, lineCount);
      marks.deleted.add(at);
      marks.removed.set(at, base.slice(from, from + del).join("\n"));
    }
  }
}
