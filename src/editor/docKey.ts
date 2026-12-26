import { Facet } from "@codemirror/state";

/** 当前视图所显示文档的稳定标识（博客/简单是 `模式:标签id`，笔记是标签 id）。
 *
 *  异步任务（贴图上传落盘等）完成后拿它确认视图仍是发起时那一篇：
 *  切走了就不往当前文档里写，记到 pending 里等切回原文档再落位。
 *  用闭包而不是字符串：同一个编辑器实例切标签时不重建。 */
export type DocKeyReader = () => string;

export const docKeyReader = Facet.define<DocKeyReader, DocKeyReader>({
  combine: (values) => values[0] ?? (() => ""),
});
