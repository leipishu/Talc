import { EditorState, type Extension } from "@codemirror/state";
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search";
import type { KeyBinding } from "@codemirror/view";
import { t } from "../i18n";

/** 查找替换面板的文案：CodeMirror 用 phrases 查这些固定键。 */
export function searchPhrases(): Record<string, string> {
  return {
    Find: t("editor.search.find"),
    Replace: t("editor.search.replace"),
    next: t("editor.search.next"),
    previous: t("editor.search.previous"),
    all: t("editor.search.selectAll"),
    "match case": t("editor.search.matchCase"),
    regexp: t("editor.search.regexp"),
    "by word": t("editor.search.byWord"),
    replace: t("editor.search.replaceOne"),
    "replace all": t("editor.search.replaceAll"),
    close: t("editor.search.close"),
    "current match": t("editor.search.currentMatch"),
    "on line": t("editor.search.onLine"),
    "replaced $ matches": t("editor.search.replacedMatches"),
    "replaced match on line $": t("editor.search.replacedLine"),
  };
}

/** 与现有全局快捷键不冲突的查找键位：保留 Mod-f / F3 / Mod-g / Esc，
 *  剔除 Mod-Shift-l（笔记反链）、Mod-Alt-g（跳行）、Mod-d（选下一个相同项）。 */
export function searchKeymapForEditor(): KeyBinding[] {
  const reserved = new Set(["Mod-Shift-l", "Mod-Alt-g", "Mod-d"]);
  return searchKeymap.filter((binding) => !reserved.has(binding.key ?? ""));
}

/** 主编辑器共用的查找替换扩展：顶部面板 + 选中词自动高亮。 */
export function editorSearch(): Extension {
  return [
    EditorState.phrases.of(searchPhrases()),
    search({ top: true }),
    highlightSelectionMatches(),
  ];
}
