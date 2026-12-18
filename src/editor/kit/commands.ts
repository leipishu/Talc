import type { Component } from "solid-js";
import type { FormatAction } from "../format";
import type { t } from "../../i18n";

type MessageKey = Parameters<typeof t>[0];
import {
  IconCode,
  IconLinks,
  IconListOl,
  IconListUl,
  IconQuote,
  IconRule,
  IconTable,
  IconTask,
} from "../../ui/icons";
import { IconCodeBlock, IconFootnote, IconWiki } from "../../ui/formatIcons";

/** 一条编辑命令：格式栏按钮、斜杠菜单、快捷键都读同一张表。
 *
 *  `label` 是短名字（斜杠菜单直接显示），`hint` 是快捷键提示（只进 tooltip），
 *  `text` / `icon` 二选一决定按钮长什么样。 */
export interface EditorCommand {
  id: FormatAction;
  label: MessageKey;
  hint?: MessageKey;
  text?: string;
  icon?: Component<{ size?: number }>;
}

/** 分组只影响格式栏里的分隔线，斜杠菜单按同一顺序平铺。 */
export const EDITOR_COMMANDS: EditorCommand[][] = [
  [
    { id: "h1", label: "fmt.h1", text: "H1" },
    { id: "h2", label: "fmt.h2", text: "H2" },
    { id: "h3", label: "fmt.h3", text: "H3" },
  ],
  [
    { id: "bold", label: "fmt.bold", hint: "fmt.boldHint", text: "B" },
    { id: "italic", label: "fmt.italic", hint: "fmt.italicHint", text: "I" },
    { id: "strike", label: "fmt.strike", text: "S" },
    { id: "code", label: "fmt.code", icon: IconCode },
  ],
  [
    { id: "quote", label: "fmt.quote", icon: IconQuote },
    { id: "bullet", label: "fmt.bullet", icon: IconListUl },
    { id: "ordered", label: "fmt.ordered", icon: IconListOl },
    { id: "task", label: "fmt.task", icon: IconTask },
  ],
  [
    { id: "codeblock", label: "fmt.codeblock", icon: IconCodeBlock },
    { id: "table", label: "fmt.table", icon: IconTable },
    { id: "link", label: "fmt.link", icon: IconLinks },
    { id: "footnote", label: "fmt.footnote", icon: IconFootnote },
    { id: "wiki", label: "fmt.wiki", icon: IconWiki },
    { id: "rule", label: "fmt.rule", icon: IconRule },
  ],
];

/** 平铺之后的命令表：斜杠菜单按这个顺序列出。 */
export const FLAT_COMMANDS: EditorCommand[] = EDITOR_COMMANDS.flat();
