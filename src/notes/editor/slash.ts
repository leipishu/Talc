import { autocompletion } from "@codemirror/autocomplete";
import type { Completion, CompletionContext, CompletionResult } from "@codemirror/autocomplete";
import type { EditorView } from "@codemirror/view";
import { t } from "../../i18n";

/** 一条斜杠命令：插入的文本 + 光标落在哪（默认末尾）。 */
interface SlashItem extends Completion {
  insert: string;
  cursor?: number;
}

const TABLE = "| 列 1 | 列 2 | 列 3 |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |\n";

function items(): SlashItem[] {
  return [
    { label: t("slash.h1"), detail: "#", insert: "# " },
    { label: t("slash.h2"), detail: "##", insert: "## " },
    { label: t("slash.h3"), detail: "###", insert: "### " },
    { label: t("slash.bullet"), detail: "-", insert: "- " },
    { label: t("slash.number"), detail: "1.", insert: "1. " },
    { label: t("slash.todo"), detail: "- [ ]", insert: "- [ ] " },
    { label: t("slash.quote"), detail: ">", insert: "> " },
    { label: t("slash.code"), detail: "```", insert: "```\n\n```", cursor: 4 },
    { label: t("slash.table"), detail: "|", insert: TABLE, cursor: 2 },
    { label: t("slash.rule"), detail: "---", insert: "---\n" },
    { label: t("slash.link"), detail: "[[ ]]", insert: "[[]]", cursor: 2 },
  ];
}

/** 把 `/xxx` 换成模板，并把光标放到该落的位置。 */
/** 把 `/xxx` 换成模板，并把光标放到该落的位置。
 *  CodeMirror 给的 completion 是宽类型，模板信息挂在 `insert` 上。 */
function applyTemplate(view: EditorView, completion: Completion, from: number, to: number): void {
  const item = completion as SlashItem;
  // 触发用的那个 `/` 不在过滤范围里（否则查询串是"/"，什么都匹配不上），
  // 所以替换时要往前多删一个字符。
  const start = from > 0 && view.state.sliceDoc(from - 1, from) === "/" ? from - 1 : from;
  view.dispatch({
    changes: { from: start, to, insert: item.insert },
    selection: { anchor: start + (item.cursor ?? item.insert.length) },
  });
}

function source(context: CompletionContext): CompletionResult | null {
  const match = context.matchBefore(/\/[^\s/]*/);
  if (!match) return null;

  // 只认行首的斜杠：正文里的 `和/或`、路径里的 `/` 都不该弹出菜单
  const line = context.state.doc.lineAt(match.from);
  if (line.text.slice(0, match.from - line.from).trim() !== "") return null;

  // 过滤从 `/` 之后开始：输入 `/表` 时查询串是"表"，而不是"/表"
  return {
    from: match.from + 1,
    options: items().map((item) => ({ ...item, apply: applyTemplate })),
    validFor: /^\/[^\s/]*$/,
  };
}

/** 行首 `/` 触发的插入菜单。键盘上下 + 回车即可完成，鼠标只是备选。 */
export const slashMenu = autocompletion({
  override: [source],
  icons: false,
  activateOnTyping: true,
  closeOnBlur: true,
});
