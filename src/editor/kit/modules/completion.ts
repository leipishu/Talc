import { autocompletion, snippet } from "@codemirror/autocomplete";
import type {
  Completion,
  CompletionContext,
  CompletionResult,
  CompletionSource,
} from "@codemirror/autocomplete";
import type { EditorView } from "@codemirror/view";
import type { FormatAction } from "../../format";
import { runFormat } from "../../format";
import { t } from "../../../i18n";
import { syntaxTree } from "@codemirror/language";
import type { SyntaxNode } from "@lezer/common";
import { SLASH_VALID_FOR, isSlashPrefix } from "../../slashTrigger";
import { FLAT_COMMANDS } from "../commands";
import { settings } from "../../../app/settings";
import { parseSnippets, type Snippet } from "../../snippets";

type CommandCompletion = Completion & { actionId: FormatAction };

/** 双链补全：`[[` 之后列文件名。博客读 vault，笔记读自己的目录树，都从这里注入。 */
export function wikiSource(names: () => string[]): CompletionSource {
  return (context: CompletionContext): CompletionResult | null => {
    const before = context.matchBefore(/\[\[[^\]\n]*$/);
    if (!before) return null;

    const files = names();
    if (files.length === 0) return null;

    return {
      from: before.from + 2,
      options: files.map((name) => ({ label: name.replace(/\.mdx?$/, ""), type: "text" })),
      validFor: /^[^\]\n]*$/,
    };
  };
}

/** 斜杠菜单：行首 `/` 之后列命令。选中后先删掉 `/查询串`，再执行命令——
 *  命令本身（标题、列表、表格…）由 `format.ts` 那张表负责，这里不重复实现模板。 */
function applyCommand(view: EditorView, completion: Completion, from: number, to: number): void {
  const command = completion as CommandCompletion;
  // 触发用的 `/` 不在过滤范围里，替换时要往前多删一个字符
  const start = from > 0 && view.state.sliceDoc(from - 1, from) === "/" ? from - 1 : from;
  view.dispatch({ changes: { from: start, to, insert: "" } });
  runFormat(view, command.actionId);
}

let cachedRaw: string | null = null;
let cachedSnippets: Snippet[] = [];

/** 设置里的片段配置按原文缓存：每次弹斜杠菜单都 JSON.parse 一遍不值当。 */
function currentSnippets(): Snippet[] {
  const raw = settings().editor.snippets;
  if (raw === cachedRaw) return cachedSnippets;
  cachedRaw = raw;
  cachedSnippets = parseSnippets(raw);
  return cachedSnippets;
}

/** 把片段模板包成补全的 apply：先删掉触发用的 `/触发词`，再按模板展开并选中首个占位。 */
function applySnippetTemplate(template: string) {
  const expand = snippet(template);
  return (view: EditorView, completion: Completion, from: number, to: number): void => {
    const start = from > 0 && view.state.sliceDoc(from - 1, from) === "/" ? from - 1 : from;
    expand(view, completion, start, to);
  };
}

const CODE_NODES = new Set(["InlineCode", "FencedCode", "CodeBlock", "CodeText"]);

/** 光标处是否落在代码块 / 行内代码里（那里的 `/` 是内容，不该弹菜单）。 */
function inCode(state: CompletionContext["state"], pos: number): boolean {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
  while (node) {
    if (CODE_NODES.has(node.name)) return true;
    node = node.parent;
  }
  return false;
}

function slashSource(context: CompletionContext): CompletionResult | null {
  const match = context.matchBefore(/\/[^\s/]*/);
  if (!match) return null;

  // 只认行首或合法块前缀（缩进 / 引用 / 列表 / 任务框）之后的斜杠：
  // 正文里的 `和/或`、路径里的 `/` 都不该弹出菜单。
  const line = context.state.doc.lineAt(match.from);
  if (!isSlashPrefix(line.text.slice(0, match.from - line.from))) return null;
  if (inCode(context.state, match.from)) return null;

  const options: Completion[] = FLAT_COMMANDS.map((command) => ({
    label: t(command.label),
    detail: command.hint ? t(command.hint) : undefined,
    actionId: command.id,
    apply: applyCommand,
  }));
  // 用户自定义片段排在命令之后：同名时内置命令先被选中，不会被片段顶掉
  for (const item of currentSnippets()) {
    options.push({
      label: item.trigger,
      detail: t("editor.snippet.detail"),
      type: "snippet",
      apply: applySnippetTemplate(item.body),
    });
  }

  // 过滤从 `/` 之后算起：输入 `/表` 时查询串是"表"，而不是"/表"；
  // `validFor` 必须与这个起点一致（不含前导 `/`），否则每敲一字都会失效重查。
  return { from: match.from + 1, options, validFor: SLASH_VALID_FOR };
}

/** 一份补全装配：双链 + 斜杠。
 *
 *  两个源必须合成一个 `autocompletion`——`override` 是整体替换语义，
 *  谁后挂谁把前一个顶掉，笔记里"补全突然没了"就是这么来的。 */
export function completions(options: {
  names: () => string[];
  /** 笔记模式自己那份双链补全（路径/别名/标题）；不给就用文件名版 */
  wiki?: CompletionSource;
}): ReturnType<typeof autocompletion> {
  return autocompletion({
    override: [options.wiki ?? wikiSource(options.names), slashSource],
    icons: false,
    activateOnTyping: true,
    closeOnBlur: true,
  });
}
