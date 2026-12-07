import { loadOnce } from "./async";
import { chunk } from "./chunks";
import { route } from "./modes/state";

/** 首屏必须到货的界面块。
 *
 *  笔记外壳、博客 / 简单工作区仍然按需加载：先露面再等块到货，用户看到的就是
 *  「只有标题栏的空壳 → 内容突然弹出来」。宁可晚几毫秒，也不要让人看见半成品。
 *  启动台是默认屏，也必须等：它到货之前窗口一露面就是一张空画布。 */
export function firstScreen(): Promise<unknown> {
  switch (route()) {
    case "notes":
      return loadOnce("chunk:notes-app", chunk.notesApp);
    case "blog":
      return loadOnce("chunk:blog", chunk.blogWorkspace);
    case "simple":
      return loadOnce("chunk:simple", chunk.simpleWorkspace);
    default:
      return loadOnce("chunk:launcher", chunk.launcher);
  }
}
