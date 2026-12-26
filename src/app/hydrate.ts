import { normalizeEol } from "../doc/eol";
import { rememberEncoding } from "../doc/encoding";
import { canApplyHydratedText } from "./saveBack";
import { createLoader } from "../editor/kit/loader";
import type { Loader } from "../editor/kit/loader";
import { readDocumentEncoded } from "../ipc";
import { docKey, dropState, sessions, setSessions } from "./modes/state";
import type { ModeId } from "./modes/types";
import { rememberSnapshot } from "./snapshots";

/** 会话只给干净标签存路径。恢复之后正文要按需补读，这里负责这件事。
 *
 *  为什么不在启动时同步读完：12 个标签 × 3000 行 ≈ 3MB 的正文，序列化进
 *  localStorage 再解析回来要十几毫秒，而且会吃穿配额。改成"路径 + 脏标签正文"
 *  之后，启动只剩几 KB 的 JSON；正文按标签补，活跃那一篇在挂载前补完。
 *
 *  读盘的并发去重与空闲调度在 `editor/kit/loader`，笔记模式走的是同一条链路。 */

function tabOf(id: ModeId, tabId: string) {
  return sessions[id].tabs.find((item) => item.id === tabId) ?? null;
}

/** 这个标签的正文还没到。 */
export function tabStale(id: ModeId, tabId: string): boolean {
  const tab = tabOf(id, tabId);
  return tab?.stale === true && tab.path !== null;
}

function applyText(id: ModeId, tabId: string, text: string): void {
  const index = sessions[id].tabs.findIndex((item) => item.id === tabId);
  if (index < 0) return;
  if (!canApplyHydratedText(sessions[id].tabs[index])) return;

  setSessions(id, "tabs", index, { text, saved: text, dirty: false, stale: false });
  // 挂载时建的是空状态：留着它，切回来会拿到一份空文档
  dropState(docKey(id, tabId));
  // 投影跟着走：大纲、字数、保存都读它
  if (sessions[id].activeTab === tabId) {
    setSessions(id, { text, saved: text, dirty: false });
  }
}

/** 每个模式一个 loader：键就是标签 id，模式之间不互相串。 */
const loaders = new Map<ModeId, Loader>();

function loaderFor(id: ModeId): Loader {
  const cached = loaders.get(id);
  if (cached) return cached;

  const made = createLoader(
    {
      path: (tabId) => tabOf(id, tabId)?.path ?? null,
      stale: (tabId) => tabStale(id, tabId),
      text: (tabId) => tabOf(id, tabId)?.text ?? "",
      apply: (tabId, text) => applyText(id, tabId, text),
      fail: () => undefined,
    },
    async (path) => {
      const decoded = await readDocumentEncoded(path);
      rememberEncoding(path, decoded.encoding);
      const text = normalizeEol(path, decoded.text);
      rememberSnapshot(path, text);
      return text;
    },
  );

  loaders.set(id, made);
  return made;
}

/** 补读一个标签。同一个标签同时只读一次；已经读过就直接返回。 */
export async function loadTabText(id: ModeId, tabId: string): Promise<void> {
  await loaderFor(id).load(tabId);
}

/** 正文补回来之后回调一次，拿到的是刚读到的文本。 */
export function whenLoaded(id: ModeId, tabId: string, run: (text: string) => void): void {
  loaderFor(id).when(tabId, run);
}

/** 启动后台把其余标签补完，切过去就不用等。不抢首帧。 */
export function hydrateRest(id: ModeId): void {
  loaderFor(id).rest(sessions[id].tabs.filter((tab) => tab.stale === true).map((tab) => tab.id));
}
