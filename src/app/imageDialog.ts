import { createSignal } from "solid-js";
import type { EditorView } from "@codemirror/view";

/** 插入 / 编辑图片的请求。
 *
 *  弹窗挂在 `App` 上而不是某个面板里：笔记模式有自己的外壳（`NotesApp`），
 *  博客走共享外壳，同一个弹窗不能依赖任何一边的组件树。
 *  模式与库根在打开时现取——调用方（图片 widget、格式栏）不需要知道它们。 */

export interface ImageRequest {
  view: EditorView;
  /** 要替换的区间；`from === to` 表示在光标处插入 */
  from: number;
  to: number;
  src: string;
  alt: string;
  /** 打开后做什么：直接编辑，还是先问"要不要删"。右键菜单用它。 */
  intent?: "edit" | "delete";
}

const [imageRequest, setImageRequest] = createSignal<ImageRequest | null>(null);

export { imageRequest };

export function openImageDialog(next: ImageRequest): void {
  setImageRequest(next);
}

export function closeImageDialog(): void {
  setImageRequest(null);
}
