import { loadOnce } from "./async";
import { chunk } from "./chunks";
import { route } from "./modes/state";

/** 首屏必须到货的界面块。
 *
 *  笔记外壳、博客 / 简单工作区仍然按需加载：先露面再等块到货，用户看到的就是
 *  「只有标题栏的空壳 → 内容突然弹出来」。宁可晚几毫秒，也不要让人看见半成品。
 *  启动台例外——它是默认屏，已经并进启动包，这里直接放行。 */
export function firstScreen(): Promise<unknown> {
  switch (route()) {
    case "notes":
      return loadOnce("chunk:notes-app", chunk.notesApp);
    case "blog":
      return loadOnce("chunk:blog", chunk.blogWorkspace);
    case "simple":
      return loadOnce("chunk:simple", chunk.simpleWorkspace);
    default:
      // 启动台已经在启动包里：再发一次 chunk 请求只会多一个瀑布
      return Promise.resolve();
  }
}
