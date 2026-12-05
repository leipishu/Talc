/** 力导向布局：Barnes–Hut 四叉树 + 速度积分。
 *
 *  跑在 Worker 里（`graph.worker.ts`），主线程只负责把位置画出来。1000 个节点
 *  一次全对全算斥力是 10⁶ 对，每帧都做会直接把 UI 拖死；四叉树把每次求和的
 *  代价压到 O(log n)，这是"拖动 ≥ 50fps"的前提。
 *
 *  这里不碰 DOM、不读全局状态：输入是位置与边，输出是位置。纯函数式的输入输出
 *  让 Worker 的边界只有一条消息，也方便将来换布局算法。 */

export interface SimOptions {
  /** 斥力强度，越大节点摊得越开 */
  charge: number;
  /** 边的理想长度 */
  linkDistance: number;
  /** 边向理想长度收敛的强度 */
  linkStrength: number;
  /** 向原点的向心力，防止孤立节点漂到无穷远 */
  gravity: number;
  /** 每帧速度保留比例 */
  damping: number;
  /** 四叉树近似阈值：越大越粗糙越快 */
  theta: number;
}

export const DEFAULT_SIM: SimOptions = {
  charge: 7000,
  linkDistance: 70,
  linkStrength: 0.02,
  gravity: 0.012,
  damping: 0.86,
  theta: 0.9,
};

const MAX_SPEED = 24;
const MAX_DEPTH = 16;

/** 四叉树节点。`body` 只在叶子里有效：-1 表示这是内部节点。 */
class Quad {
  mass = 0;
  cx = 0;
  cy = 0;
  body = -1;
  kids: Quad[] | null = null;

  constructor(
    readonly x0: number,
    readonly y0: number,
    readonly x1: number,
    readonly y1: number,
  ) {}
}

export class Simulation {
  readonly count: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly fixed: Uint8Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly fx: Float32Array;
  private readonly fy: Float32Array;
  private readonly edges: Int32Array;
  private readonly order: Int32Array;
  private readonly scratch: Int32Array;
  private readonly counts = new Int32Array(4);
  private root: Quad | null = null;
  private readonly opts: SimOptions;
  private readonly theta: number;
  private readonly charge: number;

  constructor(
    points: [number, number][],
    edges: [number, number][],
    options?: Partial<SimOptions>,
  ) {
    this.count = points.length;
    this.x = new Float32Array(this.count);
    this.y = new Float32Array(this.count);
    this.vx = new Float32Array(this.count);
    this.vy = new Float32Array(this.count);
    this.fx = new Float32Array(this.count);
    this.fy = new Float32Array(this.count);
    this.fixed = new Uint8Array(this.count);
    for (let i = 0; i < points.length; i++) {
      this.x[i] = points[i][0];
      this.y[i] = points[i][1];
    }

    this.edges = new Int32Array(edges.length * 2);
    edges.forEach((edge, index) => {
      this.edges[index * 2] = edge[0];
      this.edges[index * 2 + 1] = edge[1];
    });

    this.order = new Int32Array(this.count);
    this.scratch = new Int32Array(this.count);
    for (let i = 0; i < this.count; i++) this.order[i] = i;

    this.opts = { ...DEFAULT_SIM, ...options };
    this.theta = this.opts.theta;
    this.charge = this.opts.charge;
  }

  /** 走一步。`alpha` 由调用方衰减：1 是刚打开，0.01 基本静止。 */
  tick(alpha: number): void {
    if (this.count === 0) return;
    const { linkDistance, linkStrength, gravity, damping } = this.opts;
    const fx = this.fx;
    const fy = this.fy;
    fx.fill(0);
    fy.fill(0);

    this.root = this.buildTree();
    for (let i = 0; i < this.count; i++) this.repel(i, this.root);

    for (let e = 0; e < this.edges.length; e += 2) {
      const a = this.edges[e];
      const b = this.edges[e + 1];
      const dx = this.x[b] - this.x[a];
      const dy = this.y[b] - this.y[a];
      const dist = Math.hypot(dx, dy) || 0.01;
      const pull = (dist - linkDistance) * linkStrength;
      const ux = (dx / dist) * pull;
      const uy = (dy / dist) * pull;
      fx[a] += ux;
      fy[a] += uy;
      fx[b] -= ux;
      fy[b] -= uy;
    }

    for (let i = 0; i < this.count; i++) {
      if (this.fixed[i] === 1) {
        this.vx[i] = 0;
        this.vy[i] = 0;
        continue;
      }
      fx[i] -= this.x[i] * gravity;
      fy[i] -= this.y[i] * gravity;

      const vx = (this.vx[i] + fx[i] * alpha) * damping;
      const vy = (this.vy[i] + fy[i] * alpha) * damping;
      const speed = Math.hypot(vx, vy);
      const scale = speed > MAX_SPEED ? MAX_SPEED / speed : 1;
      this.vx[i] = vx * scale;
      this.vy[i] = vy * scale;
      this.x[i] += this.vx[i];
      this.y[i] += this.vy[i];
    }
  }

  /** 拖拽时把节点钉住；松手后解除，布局会重新收敛。 */
  pin(index: number, x: number, y: number): void {
    if (index < 0 || index >= this.count) return;
    this.fixed[index] = 1;
    this.x[index] = x;
    this.y[index] = y;
    this.vx[index] = 0;
    this.vy[index] = 0;
  }

  release(index: number): void {
    if (index < 0 || index >= this.count) return;
    this.fixed[index] = 0;
  }

  private buildTree(): Quad {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < this.count; i++) {
      minX = Math.min(minX, this.x[i]);
      minY = Math.min(minY, this.y[i]);
      maxX = Math.max(maxX, this.x[i]);
      maxY = Math.max(maxY, this.y[i]);
    }
    // 退化情形（只有一个节点、或全部重合）也要给一个非零尺寸的根
    const pad = Math.max(maxX - minX, maxY - minY, 1) * 0.05 + 1;
    const root = new Quad(minX - pad, minY - pad, maxX + pad, maxY + pad);
    this.fill(root, 0, this.count, 0);
    return root;
  }

  private fill(quad: Quad, lo: number, hi: number, depth: number): void {
    let mass = 0;
    let cx = 0;
    let cy = 0;
    for (let i = lo; i < hi; i++) {
      const k = this.order[i];
      mass += 1;
      cx += this.x[k];
      cy += this.y[k];
    }
    quad.mass = mass;
    quad.cx = cx / mass;
    quad.cy = cy / mass;

    if (mass === 1 || depth >= MAX_DEPTH) {
      quad.body = this.order[lo];
      return;
    }

    const mx = (quad.x0 + quad.x1) / 2;
    const my = (quad.y0 + quad.y1) / 2;
    const starts = this.partition(lo, hi, mx, my);
    const kids = [
      new Quad(quad.x0, quad.y0, mx, my),
      new Quad(mx, quad.y0, quad.x1, my),
      new Quad(quad.x0, my, mx, quad.y1),
      new Quad(mx, my, quad.x1, quad.y1),
    ];
    quad.kids = kids;
    for (let q = 0; q < 4; q++) {
      const from = starts[q];
      const to = q === 3 ? hi : starts[q + 1];
      if (to > from) this.fill(kids[q], from, to, depth + 1);
    }
  }

  /** 把 `[lo, hi)` 按象限就地分桶，返回四个桶的起始下标。 */
  private partition(lo: number, hi: number, mx: number, my: number): number[] {
    const counts = this.counts;
    counts.fill(0);
    for (let i = lo; i < hi; i++) {
      const k = this.order[i];
      counts[this.quadrant(k, mx, my)] += 1;
    }

    const starts = [lo, lo + counts[0], lo + counts[0] + counts[1], 0];
    starts[3] = starts[2] + counts[2];
    const cursor = [starts[0], starts[1], starts[2], starts[3]];

    for (let i = lo; i < hi; i++) {
      const k = this.order[i];
      this.scratch[cursor[this.quadrant(k, mx, my)]++] = k;
    }
    for (let i = lo; i < hi; i++) this.order[i] = this.scratch[i];
    return starts;
  }

  private quadrant(k: number, mx: number, my: number): number {
    return (this.x[k] >= mx ? 1 : 0) + (this.y[k] >= my ? 2 : 0);
  }

  private repel(i: number, quad: Quad | null): void {
    if (!quad || quad.mass === 0) return;
    if (quad.body === i) return;

    const dx = quad.cx - this.x[i];
    const dy = quad.cy - this.y[i];
    const d2 = Math.max(dx * dx + dy * dy, 0.01);
    const size = quad.x1 - quad.x0;

    if (quad.body >= 0 || size * size < this.theta * this.theta * d2) {
      const force = this.charge / d2;
      const dist = Math.sqrt(d2);
      this.fx[i] -= (dx / dist) * force;
      this.fy[i] -= (dy / dist) * force;
      return;
    }

    const kids = quad.kids;
    if (!kids) return;
    for (const kid of kids) this.repel(i, kid);
  }
}

/** 首次布局的落点：没有缓存位置的节点按黄金角撒在圆上。
 *  比随机撒点好——随机撒点每次重开都长得不一样，用户会以为图变了。 */
export function seedPoints(
  ids: string[],
  cached: Record<string, [number, number]>,
): [number, number][] {
  const radius = Math.max(60, Math.sqrt(ids.length) * 42);
  return ids.map((id, index) => {
    const hit = cached[id];
    if (hit) return hit;
    const angle = index * 2.399963;
    const ring = radius * Math.sqrt((index + 0.5) / Math.max(ids.length, 1));
    return [Math.cos(angle) * ring, Math.sin(angle) * ring];
  });
}
