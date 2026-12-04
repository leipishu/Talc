import { Show, createSignal, type Component, type JSX } from "solid-js";
import { Dynamic } from "solid-js/web";

/** 同一块界面只下载一次。注册表、预取、按需加载共用这份缓存，
 *  谁先发起都只发一个请求。 */
const tasks = new Map<string, Promise<unknown>>();

/** 已经到货的模块。同步读它，重复进入同一个模式时连一帧占位都不会出现。 */
const resolved = new Map<string, unknown>();

export function loadOnce<T>(key: string, load: () => Promise<T>): Promise<T> {
  const cached = tasks.get(key) as Promise<T> | undefined;
  if (cached) return cached;
  // 失败不留在缓存里：下一次真正用到时还能再试一次
  const task = load()
    .then((component) => {
      resolved.set(key, component);
      return component;
    })
    .catch((error: unknown) => {
      tasks.delete(key);
      throw error;
    });
  tasks.set(key, task);
  return task;
}

/** 异步界面块：模块到货前渲染 `fallback`，到货之后永久驻留。
 *
 *  刻意不用 `lazy` + `Suspense`。Solid 的 Suspense 计数器是"这棵子树里
 *  任何一个资源开始取数"就加一，加一时整块内容被拆掉换成 fallback，
 *  取完再重建。外壳一旦挂在顶层，切标签、点双链、换面板都会让整个窗口
 *  重画一帧——看起来就是全屏闪一下。
 *
 *  这里只关心"模块到没到"：到货之后同步取用，切回来时不会先画一帧空骨架；
 *  数据资源照常保留旧值刷新，界面不会被牵连。 */
export function Async<P extends object>(
  key: string,
  load: () => Promise<Component<P>>,
  fallback: () => JSX.Element = () => null,
): Component<P> {
  return (props: P) => {
    const cached = resolved.get(key) as Component<P> | undefined;
    const [view, setView] = createSignal<Component<P> | null>(cached ?? null);

    if (!cached) {
      void loadOnce(key, load).then(
        (component) => setView(() => component),
        (error: unknown) => console.warn(`[talc] 界面块加载失败：${key}`, error),
      );
    }

    return (
      <Show when={view()} fallback={fallback()}>
        {(component) => <Dynamic component={component()} {...props} />}
      </Show>
    );
  };
}
