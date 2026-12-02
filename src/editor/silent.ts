import { Annotation } from "@codemirror/state";

/** 程序化跳转（大纲、搜索、链接）打的标记。
 *  带这个标记的事务只负责把光标送过去，不算"用户正在编辑"，
 *  因此装饰层不会把 markdown 标记翻出来。 */
export const silentJump = Annotation.define<boolean>();
