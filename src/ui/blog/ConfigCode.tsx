import { Show, createEffect, createSignal, onCleanup } from "solid-js";
import { Compartment, EditorState } from "@codemirror/state";
import type { Extension } from "@codemirror/state";
import { EditorView, keymap, lineNumbers } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab, redo } from "@codemirror/commands";
import {
  HighlightStyle,
  LanguageDescription,
  bracketMatching,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language";
import { search, searchKeymap } from "@codemirror/search";
import { searchPhrases } from "../../editor/search";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { languages } from "@codemirror/language-data";
import { tags } from "@lezer/highlight";
import { t } from "../../i18n";
import { bumpFs, showToast } from "../../app/store";
import { siteReadConfig, siteWriteConfig } from "../../ipc";
import { minimap } from "../../editor/minimap";
import { Button } from "../kit/core/Button";
import { CODE_BAR, CODE_BODY, CODE_PANE, CODE_TITLE } from "./cardStyles";
import { refusalText } from "./refusal";

/** 配置文件的代码编辑器：高亮、行号、缩进、搜索、Ctrl+S 保存。
 *
 *  不复用主编辑器：那一套是 Markdown 专用的（装饰层、实时预览、视图模式），
 *  把配置文件塞进去只会带上十几个用不到的扩展。这里只装"改一段文本"需要的东西。
 *
 *  语言按扩展名现取：`@codemirror/language-data` 里 yaml / toml / json / js / ts
 *  都是懒加载的，打开一份 YAML 不会把 Mermaid、KaTeX 一起拉进来。 */

/** 与源码模式共用一套排版：同一字体、字号、行高、内边距与选区色。
 *
 *  选区必须交给浏览器画：`drawSelection()` 会在正文下面铺一层自己的选区，
 *  默认是浅紫色，主题里的 `::selection` 盖不住它；源码模式因此也不用它。 */
const theme = EditorView.theme({
  "&": {
    height: "100%",
    backgroundColor: "transparent",
    color: "var(--text-1)",
  },
  ".cm-scroller": {
    overflow: "auto",
    padding: "8px 0 8vh",
    fontFamily: "var(--font-source)",
    fontSize: "var(--fs-source)",
    lineHeight: "var(--lh-source)",
  },
  ".cm-content": {
    width: "100%",
    padding: "0 16px 0 8px",
    caretColor: "var(--accent)",
  },
  ".cm-line": { padding: "0" },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftWidth: "2px",
    borderLeftColor: "var(--accent)",
  },
  "::selection": {
    backgroundColor: "var(--selection-focused) !important",
  },
  ".cm-gutters": {
    backgroundColor: "transparent",
    color: "var(--text-3)",
    border: "none",
    userSelect: "none",
  },
  ".cm-lineNumbers .cm-gutterElement": {
    padding: "0 10px 0 12px",
    minWidth: "38px",
    textAlign: "right",
  },
  ".cm-tooltip": {
    border: "1px solid var(--stroke)",
    borderRadius: "var(--r-md)",
    backgroundColor: "var(--bg-elevated)",
    boxShadow: "var(--shadow-1)",
  },
});

/** 一套通用高亮：配置文件里出现的就是键、字符串、数字、注释这几类。 */
const highlight = syntaxHighlighting(
  HighlightStyle.define([
    { tag: [tags.keyword, tags.controlKeyword, tags.moduleKeyword], color: "var(--code-keyword)" },
    { tag: [tags.string, tags.special(tags.string), tags.regexp], color: "var(--code-string)" },
    { tag: [tags.number, tags.bool, tags.null, tags.atom], color: "var(--code-number)" },
    {
      tag: [tags.comment, tags.lineComment, tags.blockComment],
      color: "var(--code-comment)",
      fontStyle: "italic",
    },
    {
      tag: [tags.propertyName, tags.attributeName, tags.definition(tags.propertyName)],
      color: "var(--code-attr)",
    },
    { tag: [tags.typeName, tags.className, tags.namespace], color: "var(--code-type)" },
    {
      tag: [tags.function(tags.variableName), tags.function(tags.propertyName)],
      color: "var(--code-fn)",
    },
    { tag: [tags.operator, tags.punctuation, tags.separator], color: "var(--text-2)" },
    { tag: [tags.tagName, tags.angleBracket], color: "var(--code-keyword)" },
    { tag: tags.heading, color: "var(--text-1)", fontWeight: "600" },
  ]),
);

/** 按文件名取语言。取不到（`.env`、没有扩展名）就只给纯文本，不猜。 */
async function languageFor(file: string): Promise<Extension> {
  const description = LanguageDescription.matchFilename(languages, file);
  if (!description) return [];
  try {
    return await description.load();
  } catch {
    return [];
  }
}

interface Hooks {
  onChange: (text: string) => void;
  onSave: () => void;
}

/** 装编辑器。缩进统一两个空格（YAML / JSON / JS 配置的通行写法），Tab 插空格。
 *
 *  不装 `drawSelection` / 活动行高亮 / 折叠槽：源码模式没有这些，
 *  多一层视觉噪音就谈不上"同一个编辑体验"。搜索与保存保留，它们是动作不是样式。 */
function buildExtensions(
  hooks: Hooks,
  language: Compartment,
  minimapComp: Compartment,
): Extension[] {
  return [
    lineNumbers(),
    history(),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    EditorView.lineWrapping,
    indentUnit.of("  "),
    EditorState.tabSize.of(2),
    theme,
    highlight,
    EditorState.phrases.of(searchPhrases()),
    search({ top: true }),
    // 语言包到货后再挂 minimap：它用当前语言的语法树着色，先挂会画成纯文本
    minimapComp.of([]),
    language.of([]),
    keymap.of([
      {
        key: "Mod-s",
        preventDefault: true,
        run: () => {
          hooks.onSave();
          return true;
        },
      },
      ...closeBracketsKeymap,
      // 与正文编辑器保持一致：Windows / Linux 上 Ctrl+Shift+Z 也是重做
      { key: "Mod-Shift-z", run: redo, preventDefault: true },
      ...defaultKeymap,
      ...searchKeymap,
      ...historyKeymap,
      indentWithTab,
    ]),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) hooks.onChange(update.state.doc.toString());
    }),
  ];
}

/** 装一个编辑器实例，语言到货之后重配那一格，并挂上 minimap。 */
function createView(host: HTMLElement, file: string, doc: string, hooks: Hooks): EditorView {
  const language = new Compartment();
  const minimapComp = new Compartment();
  const view = new EditorView({
    parent: host,
    state: EditorState.create({
      doc,
      extensions: buildExtensions(hooks, language, minimapComp),
    }),
  });
  void languageFor(file).then((extension) => {
    // 语言包到货之前可能已经换了文件：视图销毁后不再往它上面派发
    if (!view.dom.isConnected) return;
    view.dispatch({
      effects: [language.reconfigure(extension), minimapComp.reconfigure(minimap())],
    });
  });
  return view;
}

/** 读文件；换文件或卸载时丢弃晚到的结果，避免把 A 的正文画进 B。 */
function loadOnChange(
  props: { root: string; file: string },
  hooks: { before: () => void; apply: (body: string) => void; fail: () => void },
): void {
  createEffect(() => {
    const root = props.root;
    const file = props.file;
    let alive = true;
    hooks.before();
    void siteReadConfig(root, file).then(
      (body) => {
        if (alive) hooks.apply(body);
      },
      () => {
        if (alive) hooks.fail();
      },
    );
    onCleanup(() => {
      alive = false;
    });
  });
}

/** 写盘。成功与否由返回值给出，调用方据此清脏标记。 */
async function write(root: string, file: string, body: string): Promise<boolean> {
  try {
    const result = await siteWriteConfig(root, file, body);
    if (!result.applied) {
      showToast(t(refusalText(result.reason)));
      return false;
    }
    bumpFs();
    showToast(t("site.codeSaved"));
    return true;
  } catch {
    showToast(t("site.patchRefused"));
    return false;
  }
}

function CodeBar(props: { file: string; dirty: boolean; onSave: () => void }) {
  return (
    <div style={CODE_BAR}>
      <span style={CODE_TITLE} title={props.file}>
        {props.file}
      </span>
      <Show when={props.dirty}>
        <span>{t("site.codeDirty")}</span>
      </Show>
      <span style={{ flex: "1" }} />
      <Button size="sm" appearance="bare" onClick={props.onSave}>
        {t("site.codeSave")}
      </Button>
    </div>
  );
}

export function ConfigCode(props: {
  root: string;
  file: string;
  onDirty?: (dirty: boolean) => void;
}) {
  let host: HTMLDivElement | undefined;
  let view: EditorView | undefined;
  // 上一次落盘的内容：脏标记就是"当前正文 !== 它"
  let saved = "";
  const [dirty, setDirty] = createSignal(false);
  const [error, setError] = createSignal("");

  const mark = (next: boolean) => {
    setDirty(next);
    props.onDirty?.(next);
  };

  const save = async () => {
    if (!view) return;
    const body = view.state.doc.toString();
    if (await write(props.root, props.file, body)) {
      saved = body;
      mark(false);
    }
  };

  const mount = (body: string) => {
    if (!host) return;
    view?.destroy();
    saved = body;
    mark(false);
    view = createView(host, props.file, body, {
      onChange: (text) => mark(text !== saved),
      onSave: () => void save(),
    });
  };

  // 换文件就整份重建：撤销栈属于上一篇，带过去只会把 A 的改动撤进 B。
  loadOnChange(props, {
    before: () => {
      view?.destroy();
      view = undefined;
      setError("");
      mark(false);
    },
    apply: (body) => mount(body),
    fail: () => setError(t("site.codeUnreadable")),
  });

  onCleanup(() => {
    view?.destroy();
    view = undefined;
  });

  return (
    <div style={CODE_PANE}>
      <CodeBar file={props.file} dirty={dirty()} onSave={() => void save()} />
      <Show when={error()}>
        <p class="art-hint">{error()}</p>
      </Show>
      <div style={CODE_BODY} ref={host} />
    </div>
  );
}
