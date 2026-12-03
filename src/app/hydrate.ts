import { normalizeEol } from "../doc/eol";
import { readDocument } from "../ipc";
import { docKey, dropState, sessions, setSessions } from "./modes/state";
import type { ModeId } from "./modes/types";
import { rememberSnapshot } from "./snapshots";

/** 会话只给干净标签存路径。恢复之后正文要按需补读，这里负责这件事。
 *
 *  为什么不在启动时同步读完：12 个标签 × 3000 行 ≈ 3MB 的正文，序列化进
 *  localStorage 再解析回来要十几毫秒，而且会吃穿配额。改成"路径 + 脏标签正文"
 *  之后，启动只剩几 KB 的 JSON；正文按标签补，活跃那一篇在挂载前补完。 */

const inflight = new Map<string, Promise<void>>();

/** 这个标签的正文还没到。 */
export function tabStale(id: ModeId, tabId: string): boolean {
  const tab = sessions[id].tabs.find((item) => item.id === tabId);
  return tab?.stale === true && tab.path !== null;
}

function applyText(id: ModeId, tabId: string, text: string): void {
  const index = sessions[id].tabs.findIndex((item) => item.id === tabId);
  if (index < 0) return;

  setSessions(id, "tabs", index, { text, saved: text, dirty: false, stale: false });
  // 挂载时建的是空状态：留着它，切回来会拿到一份空文档
  dropState(docKey(id, tabId));
  // 投影跟着走：大纲、字数、保存都读它
  if (sessions[id].activeTab === tabId) {
    setSessions(id, { text, saved: text, dirty: false });
  }
}

/** 补读一个标签。同一个文件同时只读一次；已经读过就直接返回。 */
export async function loadTabText(id: ModeId, tabId: string): Promise<void> {
  const tab = sessions[id].tabs.find((item) => item.id === tabId);
  if (!tab || tab.stale !== true || !tab.path) return;

  const path = tab.path;
  const running = inflight.get(path);
  if (running) {
    await running;
    return;
  }

  const job = (async () => {
    try {
      const raw = await readDocument(path);
      const text = normalizeEol(path, raw);
      rememberSnapshot(path, text);
      applyText(id, tabId, text);
    } catch {
      // 文件被删或被独占：保留 stale，下次切换时再试
    } finally {
      inflight.delete(path);
    }
  })();

  inflight.set(path, job);
  await job;
}

/** 正文补回来之后回调一次，拿到的是刚读到的文本。
 *  回调返回 false 表示这一版作废（期间切走了、用户已经在空文档里敲了字）。 */
export function whenLoaded(id: ModeId, tabId: string, run: (text: string) => boolean): void {
  if (!tabStale(id, tabId)) return;
  void loadTabText(id, tabId).then(() => {
    const tab = sessions[id].tabs.find((item) => item.id === tabId);
    if (tab && tab.stale !== true) run(tab.text);
  });
}

/** 启动后台把其余标签补完，切过去就不用等。三路并发，不抢首帧。 */
export function hydrateRest(id: ModeId): void {
  const pending = sessions[id].tabs
    .filter((tab) => tab.stale === true && tab.path !== null)
    .map((tab) => tab.id);
  if (pending.length === 0) return;

  const run = async (): Promise<void> => {
    let cursor = 0;
    const worker = async (): Promise<void> => {
      while (cursor < pending.length) {
        const at = cursor++;
        await loadTabText(id, pending[at]);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  };

  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(() => void run(), { timeout: 800 });
  } else {
    window.setTimeout(() => void run(), 120);
  }
}
