import { openBlogCreate } from "./create";
import { enterRoute } from "./modes/state";
import { openDoc } from "./modes/tabs";
import type { ModeId } from "./modes/types";

/** 「新建」按模式分派。放在这里而不是 `create.ts`：它要动模式的会话，
 *  而那个模块会被笔记顶栏引用——笔记首屏不该为了一个加号背上博客的会话机。
 *
 *  - 博客：开框架向导（弹窗自己按需加载）。
 *  - 笔记：先切到笔记模式，再请它打开库向导。向导在笔记的 chunk 里，
 *    动态取，别把整个笔记拖进启动包。
 *  - 简单：直接开一张没有路径的新纸，不需要任何向导。 */

/** 空白文档：切到简单模式，开一张没有路径的新纸。 */
export function newBlankDoc(): void {
  enterRoute("simple");
  openDoc(null, "");
}

/** 新建笔记库：切到笔记模式，再请它打开库向导。 */
export function newVault(): void {
  enterRoute("notes");
  void import("../notes/onboarding/store").then((module) => module.requestVaultCreate());
}

/** 启动台的卡片与顶栏的加号共用这一处，两边的行为不会各长一套。 */
export function newFor(mode: ModeId): void {
  if (mode === "blog") openBlogCreate();
  else if (mode === "notes") newVault();
  else newBlankDoc();
}
