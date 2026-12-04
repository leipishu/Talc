import { createEffect, on } from "solid-js";
import type { ViewMode } from "../../app/modes/types";
import type { EditorSession } from "./session";

/** 切标签 / 切模式这两条接线，两种模式一模一样：文档键变了就换状态，视图模式
 *  变了就重配插槽。谁家的会话长什么样，由调用方给访问器。
 *
 *  这里踩过一次坑：把文档键当快照传进来，effect 永远只看到一个值，切标签时
 *  编辑器不换文档——看起来就像"几个文件共用同一份内容"。键必须是访问器；而且
 *  不能因为"还没有上一个键"就跳过第一次切换，`defer` 的首次回调本来就拿不到它。
 */
export function useEditorSync(args: {
  session: () => EditorSession | undefined;
  /** 当前这一栏显示的文档键 */
  key: () => string;
  /** 当前视图模式 */
  mode: () => ViewMode;
  /** 切走之前：存光标、落盘。参数是离开的那一篇 */
  beforeLeave?: (prev: string) => void;
  /** 换到新文档之后：补读正文 */
  afterOpen?: (next: string) => void;
}): void {
  createEffect(
    on(
      args.key,
      (next, prev) => {
        if (prev === next) return;
        if (prev) args.beforeLeave?.(prev);
        args.session()?.open();
        args.afterOpen?.(next);
      },
      { defer: true },
    ),
  );

  createEffect(on(args.mode, (mode) => args.session()?.setMode(mode), { defer: true }));
}
