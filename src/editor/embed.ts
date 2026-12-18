import { WidgetType } from "@codemirror/view";
import type { EditorView } from "@codemirror/view";
import type { ImageRef } from "./embedRef";
import { assetLabel, assetPathOf, decodeUrl } from "./assets";
import { mountImage } from "./imageLoader";
import { notePathReader } from "./notePath";
import { openImageDialog } from "../app/imageDialog";
import { revealImage } from "../app/imageDelete";
import { t } from "../i18n";
import { openCustomMenu } from "../ui/shell/menu";
import { copyText } from "../ui/shell/menuParts";

/** 图片本体。加载失败就换成占位卡：写明"这里有一张图、为什么没出来"，
 *  并允许重载——以前只留一个文件名胶囊，用户既不知道原因也没法重试。
 *
 *  笔记嵌入不在这里：`![[某篇笔记]]` 是另一种东西（读正文来渲染），
 *  见 `noteEmbed.ts`。两种写法共用 `embedScan.ts` 的认法，渲染各走各的。 */
export class ImageWidget extends WidgetType {
  constructor(private readonly ref: ImageRef) {
    super();
  }

  override eq(other: ImageWidget): boolean {
    return (
      other.ref.src === this.ref.src &&
      other.ref.alt === this.ref.alt &&
      other.ref.width === this.ref.width &&
      other.ref.height === this.ref.height &&
      other.ref.rootRelative === this.ref.rootRelative &&
      other.ref.from === this.ref.from &&
      other.ref.to === this.ref.to
    );
  }

  override toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement("span");
    wrap.className = "cm-embed";
    // 原生 tooltip：图床地址里的百分号转义解成可读的样子
    wrap.title = decodeUrl(this.ref.src);

    // 图片不是文字：按下时挡住选区，真正的动作放在 click 上。
    // 分开处理是因为右键也会触发 mousedown——以前一按右键就把弹窗顶出来，
    // 紧接着右键菜单又盖上去，两个界面叠在一起。
    wrap.addEventListener("mousedown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
    });
    wrap.addEventListener("click", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      this.open(view);
    });
    wrap.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      // 编辑器自己也有右键菜单：不拦住的话两份菜单会同时出现
      event.stopPropagation();
      this.menu(view, event.clientX, event.clientY);
    });

    const base = view.state.facet(notePathReader)();
    mountImage(wrap, {
      src: this.ref.src,
      alt: this.ref.alt,
      base,
      rootRelative: this.ref.rootRelative,
      width: this.ref.width ? String(this.ref.width) : null,
      height: this.ref.height ? String(this.ref.height) : null,
      // 图片解码完才知道自己多高，高度图必须重算，否则后面的行全部偏位
      onMeasure: () => view.requestMeasure(),
    });
    return wrap;
  }

  /** 左键：打开改路径 / 删图的弹窗。混合与直观模式里语法已经藏起来了，
   *  不给一个入口就等于"插进去就改不了"。 */
  private open(view: EditorView, intent: "edit" | "delete" = "edit"): void {
    openImageDialog({
      view,
      from: this.ref.from,
      to: this.ref.to,
      src: this.ref.src,
      alt: this.ref.alt,
      intent,
    });
  }

  private menu(view: EditorView, x: number, y: number): void {
    const base = view.state.facet(notePathReader)();
    const lookup = { base, rootRelative: this.ref.rootRelative };
    const local = assetPathOf(this.ref.src, lookup) !== null;
    openCustomMenu({
      x,
      y,
      title: assetLabel(this.ref.src) || this.ref.alt,
      items: [
        { label: t("image.editTitle"), run: () => this.open(view) },
        { label: t("image.delete"), danger: true, run: () => this.open(view, "delete") },
        { label: t("ctx.copyPath"), run: () => void copyText(this.ref.src) },
        ...(local
          ? [{ label: t("image.reveal"), run: () => revealImage(this.ref.src, lookup) }]
          : []),
      ],
    });
  }

  /** 图片不是文字：点它不该把光标塞进来。 */
  override ignoreEvent(): boolean {
    return true;
  }
}
