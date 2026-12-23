import type { Snapshot } from "../ipc/notes";

interface DemoSnapshotRow extends Snapshot {
  text: string;
}

const store = new Map<string, DemoSnapshotRow[]>();
let nextId = 4100;

function relKey(path: string): string {
  return path.replace(/^demo:\/\/?vault\//i, "");
}

function pushSeed(path: string, text: string, secondsAgo: number): void {
  const at = Math.floor(Date.now() / 1000) - secondsAgo;
  const row: DemoSnapshotRow = { id: nextId++, at, size: text.length, text };
  const list = store.get(path) ?? [];
  list.push(row);
  list.sort((a, b) => b.at - a.at);
  store.set(path, list);
}

function seedVariants(path: string, full: string): void {
  const paragraphs = full.split("\n\n");
  const earlier = paragraphs.slice(0, Math.max(4, paragraphs.length - 4)).join("\n\n");
  const draft1 = earlier.replace(/## /, "## 初稿备忘：");
  const draft2 = paragraphs.slice(0, Math.max(5, paragraphs.length - 2)).join("\n\n");
  pushSeed(path, draft1, 26 * 3600);
  pushSeed(path, draft2, 9 * 3600);
  pushSeed(path, `${draft2}\n\n> 晚间补记：这一段明天再核对一次措辞与来源。`, 3.5 * 3600);
  pushSeed(path, full.replace("## 当前轮次的待办清单", "## 本轮修改清单"), 0.5 * 3600);
}

export function seedDemoSnapshots(source: { path: string; text: string }[]): void {
  const targets = [
    "首页.md",
    "城市/十五分钟生活圈.md",
    "项目/城市系列专栏.md",
    "认知/卡片盒笔记法.md",
  ];
  for (const file of source) {
    if (targets.includes(file.path)) seedVariants(file.path, file.text);
  }
}

export function listDemoSnapshots(path: string): Snapshot[] {
  return (store.get(relKey(path)) ?? []).map(({ id, at, size }) => ({ id, at, size }));
}

export function readDemoSnapshot(path: string, id: number): string {
  const row = (store.get(relKey(path)) ?? []).find((item) => item.id === id);
  return row?.text ?? "";
}

export function recordDemoSnapshot(path: string, text: string): void {
  const key = relKey(path);
  const list = store.get(key) ?? [];
  const newest = list[0];
  const nowSec = Math.floor(Date.now() / 1000);
  if (newest && newest.text === text) return;
  if (newest && nowSec - newest.at < 15) return;
  list.unshift({ id: nextId++, at: nowSec, size: text.length, text });
  store.set(key, list.slice(0, 20));
}
