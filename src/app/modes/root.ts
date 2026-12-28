import { createLeaf } from "../../layout/layoutTree";
import { persist, setSessions, sessions, states, views } from "./state";
import { forgetSnapshot } from "../snapshots";
import type { ModeId } from "./types";

/** 编辑器缓存按"模式:标签"与"模式:叶子"存，一个模式的键共用一个前缀。 */
function clearCaches(id: ModeId): void {
  const prefix = `${id}:`;
  for (const key of [...states.keys()]) if (key.startsWith(prefix)) states.delete(key);
  for (const key of [...views.keys()]) if (key.startsWith(prefix)) views.delete(key);
}

/** 换根：旧根下打开的标签全部关掉，布局收回单栏。
 *
 *  博客 / 笔记换工作区时使用；简单模式换文件目录只更新 `root`、不清标签
 *  （见 `document.switchRoot`）——它的标签是文件，不是某棵树里的条目。
 *
 *  标签是"这个根里的文件"的投影。换了文件夹之后它们既不在新的文章库里，
 *  也不该继续占着标签条——留着就是在说"这些文件还开着"，而它们指向的是上一棵树。
 *  编辑器缓存一并丢掉：撤销栈、滚动位置、视图实例都是按旧文件建的，
 *  留着只会在下一次点开同名路径时串味。
 *
 *  模式偏好（视图档、工具、侧栏开合、预览尺寸）是人的习惯，不属于某个根，照旧留着。
 *  未保存的改动由调用方在换根之前处理掉（见 `document.switchRoot`）。 */
export function resetRoot(id: ModeId, root: string | null): void {
  for (const tab of sessions[id].tabs) forgetSnapshot(tab.path);
  setSessions(id, {
    root,
    tabs: [],
    layout: createLeaf("main"),
    activeLeaf: "main",
    activeTab: "",
    docPath: null,
    text: "",
    saved: "",
    dirty: false,
    external: false,
    scroll: 0,
    // 旧标签的 id 不会再出现，留着只会让"外部改动重载"那条副作用白跑一次
    reloadTab: "",
  });
  persist();
  // 放到微任务里清：布局一换，还挂着的编辑器会先把自己那一份写回缓存，
  // 紧接着就跟着卸载。等这一轮响应式跑完再删，才不会删了个寂寞。
  queueMicrotask(() => clearCaches(id));
}
