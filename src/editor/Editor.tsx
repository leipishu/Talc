import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { bracketMatching } from "@codemirror/language";
import { autocompletion } from "@codemirror/autocomplete";
import { createEffect, on, onCleanup, onMount } from "solid-js";
import type { ViewUpdate } from "@codemirror/view";
import type { ModeId, Pane, ViewMode } from "../app/modes/types";
import { useMode } from "../app/modes/context";
import type { ModeContextValue } from "../app/modes/context";
import {
  cacheView,
  cachedView,
  docKey,
  dropState,
  forgetView,
  paneTab,
  paneText,
  saveState,
  setFocusPane,
  setTabScroll,
  setTabText,
  tabScroll,
  stateFor,
} from "../app/modes/store";
import { saveFile } from "../app/document";
import { hydrateRest, loadTabText, tabStale, whenLoaded } from "../app/hydrate";
import { countWords } from "../app/text";
import { settings } from "../app/settings";
import { applyMode, COMPS, decorationsFor, guttersFor, themeFor } from "./comps";
import type { Comps } from "./comps";
import { markdownHighlight } from "./cmTheme";
import { fenceClickGuard } from "./fenceClick";
import { heightAudit } from "./heightAudit";
import { createMirror } from "./mirror";
import { setAssetRoot } from "./embed";
import { wikiCompletions } from "./wikiComplete";
interface StateDeps extends Comps {
  mode: ViewMode;
  /** 这一栏没有打开任何文件时禁止编辑，免得输入的字没有归属 */
  editable: boolean;
  onChange: (update: ViewUpdate) => void;
}

function createState(doc: string, deps: StateDeps): EditorState {
  return EditorState.create({
    doc,
    extensions: [
      history(),
      // 不用 drawSelection：它把选区画在正文底下的一层里，行高不一致时
      // 中间几行会被合成一整块（标题下选中，选区就从文字上"飘开"），
      // 行内代码的底色也会把选区盖住。原生选区贴着文字走，两头都省了。
      fenceClickGuard,
      heightAudit(),
      bracketMatching(),
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      markdown({ base: markdownLanguage, codeLanguages: languages }),
      markdownHighlight,
      autocompletion({ override: [wikiCompletions] }),
      EditorView.lineWrapping,
      EditorView.editable.of(deps.editable),
      deps.font.of(themeFor(deps.mode)),
      deps.deco.of(decorationsFor(deps.mode)),
      deps.gutter.of(guttersFor(deps.mode)),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) deps.onChange(update);
      }),
    ],
  });
}

/** 视图模式的切换靠 compartment 重配置，不重建文档，撤销栈不受影响。 */
function syncExtensions(
  current: () => EditorView | undefined,
  ctx: ModeContextValue,
  comps: Comps,
): void {
  createEffect(() => {
    const mode = ctx.session.view;
    const view = current();
    if (view) applyMode(view, mode, comps);
  });

  createEffect(() => {
    const numbered = settings().lineNumbers;
    const mode = ctx.session.view;
    current()?.dispatch({ effects: comps.gutter.reconfigure(guttersFor(mode)) });
    void numbered;
  });
}

function scrollTo(view: EditorView, scroll: number): void {
  if (scroll <= 0) return;
  requestAnimationFrame(() => {
    view.scrollDOM.scrollTop = scroll;
  });
}

/** 容器尺寸一变（分屏、预览开合、窗口缩放）就让 CodeMirror 重新折行。
 *  开合动画期间 ResizeObserver 每帧都会回调，合并到一帧里只量一次，
 *  否则整段动画都在反复 measure，手感发涩。 */
function observeResize(host: HTMLElement, view: () => EditorView | undefined): void {
  let frame = 0;
  const observer = new ResizeObserver(() => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      view()?.requestMeasure();
    });
  });
  observer.observe(host);
  onCleanup(() => {
    if (frame) cancelAnimationFrame(frame);
    observer.disconnect();
  });
}

/** 复用缓存的视图：同一栏在切模式时只搬 DOM，不重建编辑器。
 *  文档内容取"这一栏的标签"，不是会话投影——副栏看到的可能是另一篇。 */
function mountView(
  host: HTMLDivElement,
  where: { id: ModeId; pane: Pane; key: string; text: string },
  build: (doc: string) => EditorState,
): EditorView {
  const existing = cachedView(where.id, where.pane);
  if (existing) {
    host.appendChild(existing.dom);
    const saved = stateFor(where.key);
    if (saved) {
      if (existing.state !== saved) existing.setState(saved);
    } else if (existing.state.doc.toString() !== where.text) {
      existing.setState(build(where.text));
    }
    return existing;
  }

  const created = new EditorView({ parent: host, state: stateFor(where.key) ?? build(where.text) });
  cacheView(where.id, where.pane, created);
  return created;
}

interface PaneRefs {
  ctx: ModeContextValue;
  pane: Pane;
  comps: Comps;
  view: () => EditorView | undefined;
  keyRef: { value: string };
  build: (doc: string) => EditorState;
}

/** 换标签：把当前状态存档，再取出目标标签的状态（没有就按文本新建）。
 *  目标标签的正文还没从磁盘补读回来时，先读再建——否则会拿空文档盖掉它。 */
function watchTabs(ref: PaneRefs): void {
  const { ctx, pane, comps, keyRef, build } = ref;
  createEffect(
    on(
      () => docKey(ctx.id, paneTab(ctx.id, pane)),
      (next) => {
        const view = ref.view();
        if (!view || next === keyRef.value) return;
        saveState(keyRef.value, view.state);
        keyRef.value = next;

        const tabId = paneTab(ctx.id, pane);
        const apply = (): void => {
          // 等待期间又切走了：这一版已经过期
          if (keyRef.value !== next) return;
          view.setState(stateFor(next) ?? build(paneText(ctx.id, pane)));
          // 每个标签的状态里各存了一份视图模式，恢复后要按当前模式重配一次
          applyMode(view, ctx.session.view, comps);
          view.requestMeasure();
          scrollTo(view, tabScroll(ctx.id, paneTab(ctx.id, pane)));
        };

        if (tabStale(ctx.id, tabId)) void loadTabText(ctx.id, tabId).then(apply);
        else apply();
      },
      { defer: true },
    ),
  );
}

/** 同一篇文档被外部改写：丢弃撤销栈，按新文本重建（只重建显示它的那一栏）。 */
function watchReload(ref: PaneRefs): void {
  const { ctx, pane, keyRef, build } = ref;
  createEffect(
    on(
      () => ctx.session.reload,
      () => {
        const view = ref.view();
        if (!view) return;
        if (paneTab(ctx.id, pane) !== ctx.session.reloadTab) return;
        dropState(keyRef.value);
        view.setState(build(paneText(ctx.id, pane)));
      },
      { defer: true },
    ),
  );
}

interface ReleaseArgs {
  ctx: ModeContextValue;
  pane: Pane;
  keyRef: { value: string };
  view: EditorView;
  autosave: number | undefined;
}

/** 卸载一栏：存下状态与滚动位置，视图本体留着给下次挂载复用。 */
function releaseView(args: ReleaseArgs): void {
  const { ctx, pane, keyRef, view, autosave } = args;
  window.clearTimeout(autosave);
  saveState(keyRef.value, view.state);
  const tabId = paneTab(ctx.id, pane);
  if (pane === "main") ctx.patch({ scroll: view.scrollDOM.scrollTop });
  else if (tabId) setTabScroll(ctx.id, tabId, view.scrollDOM.scrollTop);
  forgetView(ctx.id, pane, view);
  // 不销毁：视图留给下次挂载，切换模式才不会重建
  view.dom.remove();
}

/** 恢复出来的标签挂载时正文还没到：补读回来之后原地换掉文档。
 *  挂载是同步的（owner 上下文不能跨 await），所以先建空状态再替换。 */
function fillStale(ref: {
  ctx: ModeContextValue;
  pane: Pane;
  comps: Comps;
  keyRef: { value: string };
  view: EditorView;
  build: (doc: string) => EditorState;
}): void {
  const tabId = paneTab(ref.ctx.id, ref.pane);
  whenLoaded(ref.ctx.id, tabId, (text) => {
    // 期间又切走了，或者用户已经在空文档里敲了字
    if (ref.keyRef.value !== docKey(ref.ctx.id, tabId)) return false;
    if (ref.view.state.doc.length > 0) return false;
    ref.view.setState(ref.build(text));
    applyMode(ref.view, ref.ctx.session.view, ref.comps);
    ref.view.requestMeasure();
    return true;
  });
}

interface MountArgs {
  host: HTMLDivElement;
  ctx: ModeContextValue;
  pane: Pane;
  comps: Comps;
  keyRef: { value: string };
  build: (doc: string) => EditorState;
}

/** 挂载一栏：视图、滚动、尺寸监听、标签切换、外部改写与后台补读。
 *  必须在 onMount 里同步调用——里面注册的 effect 与 cleanup 依赖当前 owner。 */
function mountInto(args: MountArgs): EditorView {
  const { host, ctx, pane, comps, keyRef, build } = args;
  const view = mountView(
    host,
    { id: ctx.id, pane, key: keyRef.value, text: paneText(ctx.id, pane) },
    build,
  );
  view.requestMeasure();
  scrollTo(view, pane === "main" ? ctx.session.scroll : tabScroll(ctx.id, paneTab(ctx.id, pane)));
  observeResize(host, () => view);
  syncExtensions(() => view, ctx, comps);

  const refs: PaneRefs = { ctx, pane, comps, view: () => view, keyRef, build };
  watchTabs(refs);
  watchReload(refs);

  fillStale({ ctx, pane, comps, keyRef, view, build });
  hydrateRest(ctx.id); // 其余标签在空闲时补完，切过去就是现成的
  return view;
}

/** 一栏编辑器。主栏与副栏各一个实例，状态按 `模式:标签` 存取。 */
export function Editor(props: { pane?: Pane }) {
  const ctx = useMode();
  const pane = () => props.pane ?? "main";
  let host: HTMLDivElement | undefined;
  let view: EditorView | undefined;

  const comps = COMPS;
  const keyRef = { value: docKey(ctx.id, paneTab(ctx.id, pane())) };
  let autosave: number | undefined;
  const textAfter = createMirror();

  // 图片相对路径按仓库根解析；换仓库时要跟着换
  createEffect(() => setAssetRoot(ctx.session.root));

  const build = (doc: string) =>
    createState(doc, {
      ...comps,
      mode: ctx.session.view,
      editable: paneTab(ctx.id, pane()) !== "",
      onChange: (update) => {
        const { text, edit } = textAfter(update);
        // 先把字数算掉（只重数改动那一段），页脚与属性条随后读同一个字符串就直接命中
        countWords(text, edit);
        // 副栏里的输入不改会话投影，只写回那一份标签记录
        if (pane() !== "main") {
          const tabId = paneTab(ctx.id, "split");
          if (tabId) setTabText(ctx.id, tabId, text);
          return;
        }
        ctx.patch({
          text,
          // 长度不同一定 dirty，长度相同才值得逐字符比：省掉每次按键一次全文 memcmp
          dirty: text.length !== ctx.session.saved.length || text !== ctx.session.saved,
        });
        if (!settings().autosave) return;
        window.clearTimeout(autosave);
        autosave = window.setTimeout(() => void saveFile(), 2000);
      },
    });

  onMount(() => {
    if (!host) return;
    view = mountInto({ host, ctx, pane: pane(), comps, keyRef, build });

    onCleanup(() => {
      window.clearTimeout(autosave);
      if (view) releaseView({ ctx, pane: pane(), keyRef, view, autosave });
    });
  });

  return <div class="editor-host" ref={host} onFocusIn={() => setFocusPane(ctx.id, pane())} />;
}
