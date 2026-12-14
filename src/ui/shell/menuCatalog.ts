/** 工具栏与右键菜单共用的条目目录：设置页的开关、编辑器菜单的渲染都读这一份，
 *  两边不会各写一套顺序或漏项。 */
import type { ContextEditAction } from "../../app/settings";
import type { FormatAction } from "../../editor/format";
import type { MessageKey } from "../../i18n";

export interface EditEntry {
  id: ContextEditAction;
  label: MessageKey;
}

export interface FormatEntry {
  id: FormatAction;
  label: MessageKey;
}

/** 只有右键菜单有：工具栏上没有剪切/复制这类按钮。 */
export const EDIT_ENTRIES: EditEntry[] = [
  { id: "cut", label: "ctx.cut" },
  { id: "copy", label: "ctx.copy" },
  { id: "paste", label: "ctx.paste" },
  { id: "selectAll", label: "ctx.selectAll" },
];

export const INLINE_ENTRIES: FormatEntry[] = [
  { id: "bold", label: "fmt.bold" },
  { id: "italic", label: "fmt.italic" },
  { id: "strike", label: "fmt.strike" },
  { id: "code", label: "fmt.code" },
  { id: "link", label: "fmt.link" },
  { id: "wiki", label: "fmt.wiki" },
  { id: "footnote", label: "fmt.footnote" },
];

export const BLOCK_ENTRIES: FormatEntry[] = [
  { id: "h1", label: "fmt.h1" },
  { id: "h2", label: "fmt.h2" },
  { id: "h3", label: "fmt.h3" },
  { id: "quote", label: "fmt.quote" },
  { id: "bullet", label: "fmt.bullet" },
  { id: "ordered", label: "fmt.ordered" },
  { id: "task", label: "fmt.task" },
  { id: "codeblock", label: "fmt.codeblock" },
  { id: "table", label: "fmt.table" },
  { id: "rule", label: "fmt.rule" },
];
