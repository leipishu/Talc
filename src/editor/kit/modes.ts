import { Compartment } from "@codemirror/state";
import type { Extension } from "@codemirror/state";
import { EditorView, ViewPlugin, lineNumbers } from "@codemirror/view";
import type { FeatureMode } from "../../app/features";
import type { ViewMode } from "../../app/modes/types";
import { settings } from "../../app/settings";
import {
  liveTheme,
  markdownHighlight,
  sourceHighlight,
  sourceTheme,
  NUMBER_WIDTH_VAR,
} from "../cmTheme";
import { gitDiffGutter, gitDiffTheme, gitPeekGuard } from "../gitDiff";
import { imageHover } from "../imageHover";
import { noteHover } from "../noteHover";
import { livePreview } from "../livePreview";
import { clampToBody, protectedPrefix } from "../frontMatterGuard";
import { previewLevelFacet, calloutEnabledFacet, containerEnabledFacet } from "../marks";
import { copyExtension } from "../copy/clipboard";
import { featureOn } from "../../ext/features";
import { githubEditor } from "../githubEditLazy";
import { githubHover } from "../mentions";
import { externalLinkEditor } from "../linkEdit";
import { minimap } from "../minimap";
import { sourceTokens } from "../sourceTokens";
import { semanticEditing } from "../semantic";

/** 四个可重配插槽：主题、装饰、行号、语法高亮。 */
export interface Comps {
  font: Compartment;
  deco: Compartment;
  gutter: Compartment;
  highlight: Compartment;
}

/** compartment 是全应用共享的"插槽"：同一份文档的状态会在两栏之间搬来搬去，
 *  必须用同一组 key。否则恢复出来的状态里，旧实例配置的扩展还生效——
 *  表现就是"切到直观模式了，还是源码样式的文本"。 */
export const COMPS: Comps = {
  font: new Compartment(),
  deco: new Compartment(),
  gutter: new Compartment(),
  highlight: new Compartment(),
};

/** 源码模式：按节点分色的语法着色 + 行号；另外两种只差"标记是否隐藏"。
 *  diff 只留行号槽的色条，不给正文涂底。 */
export function decorationsFor(mode: ViewMode, modeId: FeatureMode): Extension {
  const githubOn = featureOn(modeId, "github");
  const callout = calloutEnabledFacet.of(featureOn(modeId, "callout"));
  const container = containerEnabledFacet.of(featureOn(modeId, "container"));
  // 源码模式不渲染图片与嵌入，改成悬停预览：链接看得见，效果也能确认
  if (mode === "source") {
    return [
      callout,
      container,
      sourceTokens(githubOn, {
        callout: featureOn(modeId, "callout"),
        container: featureOn(modeId, "container"),
      }),
      imageHover(),
      noteHover(),
      externalLinkEditor(),
      ...(githubOn ? [githubHover(), githubEditor()] : []),
    ];
  }
  const github = githubOn ? [githubHover(), githubEditor()] : [];
  const copy = mode === "wysiwyg" ? [previewLevelFacet.of(mode), copyExtension()] : [];
  return [
    callout,
    container,
    livePreview(mode, modeId),
    semanticEditing(mode),
    externalLinkEditor(),
    ...github,
    ...copy,
  ];
}

/** 源码模式：左对齐的代码排版 + 右侧 minimap + diff 配色。 */
export function themeFor(mode: ViewMode): Extension {
  return mode === "source" ? [sourceTheme, minimap(), gitDiffTheme] : liveTheme;
}

/** 高亮按模式分开：直观 / 混合保持旧样式，源码模式用完整的一套。 */
export function highlightFor(mode: ViewMode): Extension {
  return mode === "source" ? sourceHighlight : markdownHighlight;
}

/** 行号槽宽度只增不减，且至少留三位数字的位。
 *
 *  CodeMirror 的行号槽按「最宽的那个行号」定宽：99 → 100 多一位，整块正文连同
 *  行号横向跳 9px。删掉一行正好跨过 100（或 1000）就跳一次，看起来像是删除
 *  标记把版面挤歪了。这里把它钉成「本会话见过的最宽」，并从三位起算——
 *  短文档左侧多留一点空白，换来任何编辑都不再横向抖。 */
function stableNumberWidth(): Extension {
  const MIN_DIGITS = 3;
  const sync = (view: EditorView): void => {
    const digits = Math.max(MIN_DIGITS, String(view.state.doc.lines).length);
    const current = Number(view.dom.style.getPropertyValue(NUMBER_WIDTH_VAR)) || 0;
    if (digits > current) view.dom.style.setProperty(NUMBER_WIDTH_VAR, String(digits));
  };
  return ViewPlugin.define((view) => {
    sync(view);
    return {
      update: (update) => {
        if (update.docChanged) sync(update.view);
      },
    };
  });
}

/** 源码模式给行号；git diff 的 5px 槽始终保留，没改动时是空的。 */
export function guttersFor(mode: ViewMode): Extension {
  if (mode !== "source") return [];
  if (!settings().editor.lineNumbers) return [gitDiffGutter, gitPeekGuard];
  return [gitDiffGutter, lineNumbers(), stableNumberWidth(), gitPeekGuard];
}

/** 切视图模式只重配插槽，不重建文档，撤销栈不受影响。
 *  切进直观 / 混合时，光标若还停在源码模式的 front-matter 里，一并挪到正文开头：
 *  重配事务走的是旧状态的过滤器，保护还没来得及生效，得在这里补一次。 */
export function applyMode(
  view: EditorView,
  mode: ViewMode,
  comps: Comps,
  modeId: FeatureMode,
): void {
  const limit = mode === "source" ? 0 : protectedPrefix(view.state.doc);
  const selection = clampToBody(view.state.selection, limit);
  view.dispatch({
    ...(selection ? { selection } : {}),
    effects: [
      comps.font.reconfigure(themeFor(mode)),
      comps.deco.reconfigure(decorationsFor(mode, modeId)),
      comps.gutter.reconfigure(guttersFor(mode)),
      comps.highlight.reconfigure(highlightFor(mode)),
    ],
  });
}
