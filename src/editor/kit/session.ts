import type { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { FeatureMode } from "../../app/features";
import type { ViewMode } from "../../app/modes/types";
import { applyMode } from "./modes";
import type { Comps } from "./modes";
import { FRONT_MATTER_WRITE } from "../../doc/frontMatterWrite";
import { bumpEditTick } from "./tick";

/** 状态与视图的存取。博客与笔记各有一套 store，接口统一到这里。
 *  `null` 与 `undefined` 都当"没有"处理——两边历史实现的返回值不一样。 */
export interface SessionStore {
  stateFor(key: string): EditorState | null | undefined;
  saveState(key: string, state: EditorState): void;
  dropState(key: string): void;
  viewFor(): EditorView | null | undefined;
  keepView(view: EditorView): void;
  forgetView(view: EditorView): void;
  scroll(): number;
  saveScroll(top: number): void;
}

/** 当前该显示什么。三个取值函数在读的那一刻求值，不缓存快照。 */
export interface SessionSource {
  /** 文档键：变了就是换文档 */
  key(): string;
  /** 建状态用的正文（缓存未命中时） */
  text(): string;
  /** 当前视图模式 */
  mode(): ViewMode;
}

export interface SessionOptions {
  host: HTMLElement;
  /** 哪个模式：装饰里的扩展块按模式开关 */
  modeId: FeatureMode;
  comps: Comps;
  store: SessionStore;
  source: SessionSource;
  /** 建一份新状态。扩展装配由调用方决定，这里只负责什么时候建。 */
  build: (doc: string) => EditorState;
  /** 状态被整体换掉之后调用（补读正文、外部重载）。状态字段会跟着重建，
   *  外部塞进来的数据（diff 基线）要在这里补回去，否则切回来就没有了。 */
  onRebuild?: () => void;
}

/** 缓存状态是空文档、而标签已经有正文：这份缓存是补读之前建的，不能再用。
 *  标签本来就是空的（新建笔记）时不算——那是真实内容。 */
function isEmpty(stateLength: number, text: string): boolean {
  return stateLength === 0 && text !== "";
}

/** 编辑器的生命周期：挂载、换文档、换模式、外部重载、卸载。
 *
 *  抽出来的理由：博客与笔记各写过一遍这套东西，笔记那一份漏了"换模式"，
 *  于是点了源码按钮没有任何反应。视图只有一个主人之后，这类漏项不会再出现。
 *
 *  这个类不碰 Solid：响应式那一层留在组件里，它只提供命令式动作。 */
export class EditorSession {
  private readonly host: HTMLElement;
  private readonly comps: Comps;
  private readonly modeId: FeatureMode;
  private readonly store: SessionStore;
  private readonly source: SessionSource;
  private readonly build: (doc: string) => EditorState;
  private readonly onRebuild: (() => void) | undefined;

  private view: EditorView | null = null;
  private key: string;
  private observer: ResizeObserver | null = null;
  private frame = 0;

  constructor(options: SessionOptions) {
    this.host = options.host;
    this.comps = options.comps;
    this.modeId = options.modeId;
    this.store = options.store;
    this.source = options.source;
    this.build = options.build;
    this.onRebuild = options.onRebuild;
    this.key = options.source.key();
  }

  /** 挂载。有缓存的视图就搬回来，只换状态不重建 DOM。 */
  mount(): void {
    const existing = this.store.viewFor();
    if (existing) {
      this.host.appendChild(existing.dom);
      this.view = existing;
      this.adopt(existing);
    } else {
      const view = new EditorView({
        parent: this.host,
        state: this.stateFor(this.key, this.source.text()),
      });
      this.store.keepView(view);
      this.view = view;
    }

    this.view.requestMeasure();
    this.restoreScroll();
    this.observe();
  }

  /** 当前视图。表格导出要按视图登记处理器（分屏时两栏各是各的），
   *  只读地暴露这一个句柄，别的地方仍然走 `current`。 */
  viewOf(): EditorView | null {
    return this.view;
  }

  /** 切文档：先存档，再取目标的状态；目标没有状态就按当前正文新建。 */
  open(): void {
    const view = this.view;
    if (!view) return;

    const next = this.source.key();
    if (next === this.key) return;

    this.store.saveState(this.key, view.state);
    this.key = next;

    this.swap(this.stateFor(next, this.source.text()));
    // 每个标签的状态里各存了一份视图模式，换过去之后按当前模式重配一次
    applyMode(view, this.source.mode(), this.comps, this.modeId);
    view.requestMeasure();
    this.restoreScroll();
  }

  /** 切模式。重配插槽之后必须把新状态写回缓存，
   *  否则切走再回来会拿到旧模式的缓存，"切了又变回去"。 */
  setMode(mode: ViewMode): void {
    const view = this.view;
    if (!view) return;
    applyMode(view, mode, this.comps, this.modeId);
    this.store.saveState(this.key, view.state);
  }

  /** 扩展开关变了：重配装饰。已打开的块立刻跟着开关走，不用重开标签。 */
  refresh(): void {
    const view = this.view;
    if (!view) return;
    applyMode(view, this.source.mode(), this.comps, this.modeId);
    this.store.saveState(this.key, view.state);
  }

  /** 正文补读回来之后换掉空文档。用户已经敲了字就不动——他的字比磁盘新。 */
  adoptText(text: string): void {
    const view = this.view;
    if (!view || view.state.doc.length > 0) return;
    this.swap(this.build(text));
    applyMode(view, this.source.mode(), this.comps, this.modeId);
    view.requestMeasure();
    this.onRebuild?.();
  }

  /** 外部重载：丢弃撤销栈，按新文本重建。 */
  reset(text: string): void {
    const view = this.view;
    if (!view) return;
    this.store.dropState(this.key);
    this.swap(this.build(text));
    applyMode(view, this.source.mode(), this.comps, this.modeId);
    view.requestMeasure();
    this.onRebuild?.();
  }

  /** 整篇替换但保留撤销栈：改名改引用、冲突里"载入磁盘"用。 */
  replace(text: string): void {
    const view = this.view;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current === text) return;
    view.dispatch({
      changes: { from: 0, to: current.length, insert: text },
      // 整篇替换是程序化写入（改名改引用、载入磁盘），front-matter 也可能跟着变
      userEvent: FRONT_MATTER_WRITE,
    });
    this.store.saveState(this.key, view.state);
  }

  /** 卸载：存状态与滚动位置，视图本体留给下次挂载复用。 */
  destroy(): void {
    const view = this.view;
    if (!view) return;
    this.store.saveState(this.key, view.state);
    this.store.saveScroll(view.scrollDOM.scrollTop);
    this.store.forgetView(view);
    view.dom.remove();

    if (this.frame) cancelAnimationFrame(this.frame);
    this.observer?.disconnect();
    this.observer = null;
    this.view = null;
  }

  get current(): EditorView | null {
    return this.view;
  }

  /** 这一份视图当前装的是哪一篇。异步补读回来时要靠它确认"还是不是当初那一篇"。 */
  get documentKey(): string {
    return this.key;
  }

  focus(): void {
    this.view?.focus();
  }

  /** 缓存命中就直接搬状态；没有状态而文档对不上，才重建。 */
  private adopt(view: EditorView): void {
    const saved = this.store.stateFor(this.key);
    if (saved && !isEmpty(saved.doc.length, this.source.text())) {
      if (view.state !== saved) this.swap(saved);
      return;
    }
    if (view.state.doc.toString() !== this.source.text()) {
      this.swap(this.build(this.source.text()));
    }
  }

  /** 整体换状态。`setState` 不产生事务，撤销栈却已经换了，
   *  格式栏的撤销 / 重做按钮需要一次显式通知。 */
  private swap(state: EditorState): void {
    const view = this.view;
    if (!view) return;
    view.setState(state);
    bumpEditTick();
  }

  /** 这一篇该用哪份状态。
   *
   *  缓存里是空文档、而标签已经有正文，说明那份状态是在补读之前建的
   *  （恢复会话时标签只有路径）。继续用它，编辑器会一直空着，
   *  而标签记录里明明有内容——看起来就像"文件打不开"。 */
  private stateFor(key: string, text: string): EditorState {
    const saved = this.store.stateFor(key);
    if (!saved || isEmpty(saved.doc.length, text)) return this.build(text);
    return saved;
  }

  private restoreScroll(): void {
    const top = this.store.scroll();
    if (top <= 0) return;
    requestAnimationFrame(() => {
      if (this.view) this.view.scrollDOM.scrollTop = top;
    });
  }

  /** 容器尺寸一变（分屏、预览开合、窗口缩放）就重新折行。
   *  动画期间 ResizeObserver 每帧都回调，合并到一帧里只量一次。 */
  private observe(): void {
    if (!this.host.isConnected) return;
    this.observer = new ResizeObserver(() => {
      if (this.frame) return;
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.view?.requestMeasure();
      });
    });
    this.observer.observe(this.host);
  }
}
