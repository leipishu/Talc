import { WidgetType } from "@codemirror/view";
import type { EditorView } from "@codemirror/view";
import type { NoteRef } from "./embedRef";
import { noteEmbedHost, type NoteEmbedAsk } from "../app/embedHost";
import { revealEmbed } from "./embedReveal";
import { buildEmbedCard, embedTitle, fillNoteEmbed } from "../preview/embeds";
import { hydrateImages } from "../preview/images";
import { featuresOf } from "../ext/features";
import { hydrateExt } from "../ext/hydrate";
import { t } from "../i18n";
import { openCustomMenu } from "../ui/shell/menu";
import { copyText } from "../ui/shell/menuParts";

/** 笔记嵌入：`![[某篇笔记]]` / `![[某篇笔记#小节]]` / `![[某篇笔记#^块]]`。
 *
 *  与图片嵌入是两条路：图片整段换成 `<img>`（`embed.ts`），这里读目标笔记的
 *  正文、剥掉 front-matter、切出小节，再按同一套 markdown 渲染塞进来。
 *  以前两种写法共用"当图片"的逻辑，`![[笔记]]` 就变成了一张指向 `.md` 的破图。
 *
 *  渲染本身在 `preview/embeds.ts`：预览面板与编辑器用同一个填充函数，
 *  同一个嵌入在两处长得一样。 */
export class NoteEmbedWidget extends WidgetType {
  constructor(
    private readonly ref: NoteRef,
    /** 宿主文档的路径（相对目标按它解析），建 widget 时取一次 */
    private readonly from: string,
  ) {
    super();
  }

  override eq(other: NoteEmbedWidget): boolean {
    return (
      other.ref.target === this.ref.target &&
      other.ref.heading === this.ref.heading &&
      other.ref.block === this.ref.block &&
      other.ref.alias === this.ref.alias &&
      other.ref.from === this.ref.from &&
      other.ref.to === this.ref.to &&
      other.from === this.from
    );
  }

  override toDOM(view: EditorView): HTMLElement {
    const box = document.createElement("span");
    box.className = "cm-embed is-note";

    // 卡片结构与预览里的占位元素一致，样式只写一份
    const card = buildEmbedCard();
    card.dataset.noteEmbed = this.ref.target;
    card.dataset.noteSub = this.ref.block ? `^${this.ref.block}` : (this.ref.heading ?? "");
    card.dataset.noteAlias = this.ref.alias ?? "";
    const content = card.querySelector<HTMLElement>(".pv-embed__content");
    if (content) content.textContent = t("embed.loading");
    box.append(card);

    const ask: NoteEmbedAsk = {
      from: this.from,
      target: this.ref.target,
      heading: this.ref.heading,
      block: this.ref.block,
      alias: this.ref.alias,
      depth: 0,
      stack: [],
    };

    // 标题与正文由 fillNoteEmbed 一起填：占位卡先显示目标名，读回来再换成真标题。
    // 折叠会改高度，所以把 requestMeasure 递进去。
    void fillNoteEmbed(card, ask, () => view.requestMeasure()).then(() => {
      // 嵌进来的正文里可能有公式 / 图表 / 图片：挂上 DOM 之后补一遍
      hydrateExt(card, featuresOf("notes"));
      hydrateImages(card);
      // 高度变了（可能涨了上千像素），不重算后面的行全部偏位
      view.requestMeasure();
    });

    card.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.menu(view, event.clientX, event.clientY);
    });
    return box;
  }

  /** 右键：打开原笔记 / 就地改源码 / 复制 / 移除。
   *  直观模式里语法被藏起来了，不给这几个入口就等于"插进去就改不了"。 */
  private menu(view: EditorView, x: number, y: number): void {
    const host = noteEmbedHost();
    openCustomMenu({
      x,
      y,
      title: embedTitle(this.ref),
      items: [
        {
          label: t("embed.open"),
          run: () =>
            host?.openRef({
              from: this.from,
              target: this.ref.target,
              heading: this.ref.heading,
            }),
        },
        { label: t("embed.edit"), run: () => this.edit(view) },
        {
          label: t("embed.copy"),
          run: () => void copyText(view.state.sliceDoc(this.ref.from, this.ref.to)),
        },
        { label: t("embed.remove"), danger: true, run: () => this.remove(view) },
      ],
    });
  }

  /** 露出源码并把光标放到末尾：改目标、改小节都在这段文本里。 */
  private edit(view: EditorView): void {
    view.dispatch({
      effects: revealEmbed.of({ from: this.ref.from, to: this.ref.to }),
      selection: { anchor: this.ref.to },
      scrollIntoView: true,
    });
    view.focus();
  }

  private remove(view: EditorView): void {
    view.dispatch({ changes: { from: this.ref.from, to: this.ref.to, insert: "" } });
    view.focus();
  }

  /** 嵌入不是正文：点它不该把光标塞进来。 */
  override ignoreEvent(): boolean {
    return true;
  }
}
