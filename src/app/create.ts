import { createSignal } from "solid-js";

/** 新建博客的弹窗开关。这个模块只放**一个信号**，不碰模式与文档：
 *  笔记顶栏也要挂"新建"按钮，而笔记的首屏体积预算里容不下
 *  `modes/state` 与 `modes/tabs`（那是博客 / 简单模式的会话机）。
 *  真正按模式分派动作在 `newMode.ts`。 */

const [blogOpen, setBlogOpen] = createSignal(false);

export { blogOpen };

export function openBlogCreate(): void {
  setBlogOpen(true);
}

export function closeBlogCreate(): void {
  setBlogOpen(false);
}
