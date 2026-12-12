import { Facet } from "@codemirror/state";

/** 当前文档在库里的路径（笔记标签给的是绝对路径）。
 *
 *  笔记嵌入要按"这一篇所在目录"解析相对目标，而编辑器本身与模式无关：
 *  博客的文档没有这个值，拿到空串就按库根解析。
 *
 *  用闭包而不是字符串：同一个编辑器实例切标签时不重建，闭包里读的是
 *  当前标签，换篇之后不必重新配置。 */
export type NotePathReader = () => string;

export const notePathReader = Facet.define<NotePathReader, NotePathReader>({
  combine: (values) => values[0] ?? (() => ""),
});
