/// <reference lib="webworker" />
import { Simulation, seedPoints } from "./force";

/** 布局 Worker。主线程只发"图变了""拖了某个节点"，这里负责迭代并把坐标送回去。
 *
 *  用 `setTimeout(0)` 分批跑而不是一次跑完：一次 300 次迭代会占满一个宏任务，
 *  期间收不到 pin/release 消息，拖拽手感会变成"松手之后才跟上"。 */

export interface StartMessage {
  type: "start";
  ids: string[];
  edges: [number, number][];
  cached: Record<string, [number, number]>;
}

export type GraphMessage =
  | StartMessage
  | { type: "pin"; index: number; x: number; y: number }
  | { type: "release"; index: number }
  | { type: "reheat" }
  | { type: "stop" };

export interface PositionsMessage {
  type: "positions";
  x: Float32Array;
  y: Float32Array;
  alpha: number;
}

const BATCH = 4;
const ALPHA_MIN = 0.008;
const ALPHA_DECAY = 0.985;

let sim: Simulation | null = null;
let alpha = 1;
let timer: ReturnType<typeof setTimeout> | null = null;

function post(): void {
  if (!sim) return;
  const x = sim.x.slice();
  const y = sim.y.slice();
  const message: PositionsMessage = { type: "positions", x, y, alpha };
  self.postMessage(message, [x.buffer, y.buffer]);
}

function stop(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
}

function step(): void {
  timer = null;
  if (!sim) return;

  for (let i = 0; i < BATCH && alpha > ALPHA_MIN; i++) {
    sim.tick(alpha);
    alpha *= ALPHA_DECAY;
  }
  post();
  if (alpha > ALPHA_MIN) timer = setTimeout(step, 0);
}

self.onmessage = (event: MessageEvent<GraphMessage>) => {
  const message = event.data;

  if (message.type === "start") {
    stop();
    const points = seedPoints(message.ids, message.cached);
    sim = new Simulation(points, message.edges);
    alpha = 1;
    step();
    return;
  }

  if (!sim) return;

  if (message.type === "pin") {
    sim.pin(message.index, message.x, message.y);
    // 拖动中每次移动都会 pin 一次：这里只把温度抬到"邻居愿意挪一点"，
    // 不能每次抬到 0.25——那样整张图会一直在高能量状态下抽动
    alpha = Math.max(alpha, 0.08);
    if (timer === null) step();
  } else if (message.type === "release") {
    sim.release(message.index);
    // 松手之后才真正重新收敛：邻居要回到舒服的位置
    alpha = Math.max(alpha, 0.35);
    if (timer === null) step();
  } else if (message.type === "reheat") {
    alpha = 1;
    if (timer === null) step();
  } else {
    stop();
  }
};
