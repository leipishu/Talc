/** 补读正文的公共链路。
 *
 *  博客与笔记的会话形状不同（一个按窗格分组的标签数组，一个按叶子分组的
 *  字典），但"哪些标签欠正文、同一个标签只读一次、读到之后写回哪里"是同一
 *  件事。这里只留一个适配接口，并发去重、空闲调度、失败回退都收在一处——
 *  两边各写一遍的时候，笔记那份漏了去重，恢复多个标签会重复读盘。
 */

export interface LoadStore {
  /** 这个标签对应的磁盘路径；null 表示不涉及磁盘。 */
  path(key: string): string | null;
  /** 这个标签是否还欠正文。 */
  stale(key: string): boolean;
  /** 这个标签当前的正文。 */
  text(key: string): string;
  /** 读到了：写回会话。 */
  apply(key: string, text: string): void;
  /** 读不到：保留 stale，由调用方决定提示几次。 */
  fail(key: string, path: string): void;
}

export interface Loader {
  /** 读一个标签。返回是否真的读到了正文。 */
  load(key: string): Promise<boolean>;
  /** 欠正文就读，读到之后回调一次。 */
  when(key: string, run: (text: string) => void): void;
  /** 空闲时把一批标签补完。 */
  rest(keys: string[]): void;
}

const WORKERS = 3;

export function createLoader(store: LoadStore, read: (path: string) => Promise<string>): Loader {
  const inflight = new Map<string, Promise<boolean>>();

  const load = (key: string): Promise<boolean> => {
    const path = store.path(key);
    if (!path || !store.stale(key)) return Promise.resolve(false);

    const running = inflight.get(key);
    if (running) return running;

    const job = (async () => {
      try {
        store.apply(key, await read(path));
        return true;
      } catch {
        store.fail(key, path);
        return false;
      } finally {
        inflight.delete(key);
      }
    })();

    inflight.set(key, job);
    return job;
  };

  const when = (key: string, run: (text: string) => void): void => {
    if (!store.stale(key)) return;
    void load(key).then((ok) => {
      if (ok) run(store.text(key));
    });
  };

  const rest = (keys: string[]): void => {
    const pending = keys.filter((key) => store.stale(key));
    if (pending.length === 0) return;

    const run = async (): Promise<void> => {
      let cursor = 0;
      const worker = async (): Promise<void> => {
        while (cursor < pending.length) {
          const key = pending[cursor++];
          if (key) await load(key);
        }
      };
      await Promise.all(Array.from({ length: WORKERS }, worker));
    };

    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(() => void run(), { timeout: 800 });
    } else {
      window.setTimeout(() => void run(), 120);
    }
  };

  return { load, when, rest };
}
