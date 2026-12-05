/** 节点位置缓存。
 *
 *  RFC-0007 §4.6 要求"重开不跳"：力导向的初始位置是随机的，不缓存的话每次
 *  打开图谱都长成另一张图，用户的空间记忆每次都要重建。
 *
 *  按库分开存，只留最近的一批：位置是纯装饰数据，丢了顶多重排一次。 */

const KEY = "talc.notes.graph.pos.v1";
const LIMIT = 4000;

type Positions = Record<string, [number, number]>;

function read(): Record<string, Positions> {
  try {
    return JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Record<string, Positions>;
  } catch {
    return {};
  }
}

export function loadPositions(root: string): Positions {
  return read()[root] ?? {};
}

let timer: number | undefined;
let pending: { root: string; next: Positions } | null = null;

/** 布局停下之后再写：拖动过程中每帧落一次盘，既慢又没意义。 */
export function savePositions(root: string, ids: string[], x: Float32Array, y: Float32Array): void {
  const next: Positions = {};
  const count = Math.min(ids.length, LIMIT);
  for (let i = 0; i < count; i++) {
    next[ids[i]] = [Math.round(x[i] * 10) / 10, Math.round(y[i] * 10) / 10];
  }
  pending = { root, next };

  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    if (!pending) return;
    const all = read();
    all[pending.root] = pending.next;
    pending = null;
    try {
      window.localStorage.setItem(KEY, JSON.stringify(all));
    } catch {
      // 配额不足就放弃缓存：下次重排一次，不影响功能
    }
  }, 600);
}
