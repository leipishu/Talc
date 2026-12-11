import { Show, createEffect, createSignal, onCleanup } from "solid-js";
import { Compartment, EditorState } from "@codemirror/state";
import type { Extension } from "@codemirror/state";
import {
  EditorView,
  crosshairCursor,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
} from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import {
  HighlightStyle,
  LanguageDescription,
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from "@codemirror/autocomplete";
import { languages } from "@codemirror/language-data";
import { tags } from "@lezer/highlight";
import { t } from "../../i18n";
import { bumpFs, showToast } from "../../app/store";
import { siteReadConfig, siteWriteConfig } from "../../ipc";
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

const theme = EditorView.theme({
  "&": {
    height: "100%",
    backgroundColor: "transparent",
    color: "var(--text-1)",
    fontSize: "var(--fs-ui)",
  },
  ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.6", overflow: "auto" },
  ".cm-content": { padding: "10px 0", caretColor: "var(--accent)" },
  ".cm-line": { padding: "0 12px" },
  ".cm-gutters": {
    backgroundColor: "transparent",
    color: "var(--text-3)",
    border: "none",
    userSelect: "none",
  },
  ".cm-lineNumbers .cm-gutterElement": { padding: "0 8px 0 10px", minWidth: "32px" },
  ".cm-activeLine": { backgroundColor: "var(--bg-inset)" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--text-2)" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--accent)" },
  "::selection": { backgroundColor: "var(--selection-focused)" },
  ".cm-tooltip": {
    border: "1px solid var(--stroke)",
    borderRadius: "var(--r-md)",
    backgroundColor: "var(--bg-elevated)",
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

/** 装编辑器。缩进统一两个空格（YAML / JSON / JS 配置的通行写法），Tab 插空格。 */
function buildExtensions(hooks: Hooks, language: Compartment): Extension[] {
  return [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    foldGutter(),
    drawSelection(),
    dropCursor(),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    autocompletion(),
    rectangularSelection(),
    crosshairCursor(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    EditorView.lineWrapping,
    indentUnit.of("  "),
    EditorState.tabSize.of(2),
    theme,
    highlight,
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
      ...defaultKeymap,
      ...searchKeymap,
      ...historyKeymap,
      ...foldKeymap,
      ...completionKeymap,
      indentWithTab,
    ]),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) hooks.onChange(update.state.doc.toString());
    }),
  ];
}

/** 装一个编辑器实例，语言到货之后重配那一格。 */
function createView(host: HTMLElement, file: string, doc: string, hooks: Hooks): EditorView {
  const language = new Compartment();
  const view = new EditorView({
    parent: host,
    state: EditorState.create({ doc, extensions: buildExtensions(hooks, language) }),
  });
  void languageFor(file).then((extension) => {
    // 语言包到货之前可能已经换了文件：视图销毁后不再往它上面派发
    if (view.dom.isConnected) view.dispatch({ effects: language.reconfigure(extension) });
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
