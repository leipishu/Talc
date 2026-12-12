import { WidgetType } from "@codemirror/view";
import type { EditorView } from "@codemirror/view";
import type { ImageRef } from "./embedRef";
import { assetLabel, assetPathOf, decodeUrl, resolveAsset } from "./assets";
import { failCard } from "./imageFail";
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

    const show = (): void => {
      const img = document.createElement("img");
      img.alt = this.ref.alt;
      img.loading = "lazy";
      img.src = resolveAsset(this.ref.src);
      // `![[图.png|300]]`：Obsidian 的尺寸写法。高度没写就等比缩，
      // 写了两头都钉死（拉伸由用户自己负责，与 Obsidian 一致）。
      if (this.ref.width) img.style.width = `${this.ref.width}px`;
      if (this.ref.height) img.style.height = `${this.ref.height}px`;
      // 图片解码完才知道自己多高，高度图必须重算，否则后面的行全部偏位
      img.addEventListener("load", () => view.requestMeasure());
      img.addEventListener("error", () => {
        wrap.replaceChildren(
          failCard({
            src: this.ref.src,
            alt: this.ref.alt,
            retry: show,
            onMeasure: () => view.requestMeasure(),
          }),
        );
        view.requestMeasure();
      });
      wrap.replaceChildren(img);
      view.requestMeasure();
    };
    show();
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
    const local = assetPathOf(this.ref.src) !== null;
    openCustomMenu({
      x,
      y,
      title: assetLabel(this.ref.src) || this.ref.alt,
      items: [
        { label: t("image.editTitle"), run: () => this.open(view) },
        { label: t("image.delete"), danger: true, run: () => this.open(view, "delete") },
        { label: t("ctx.copyPath"), run: () => void copyText(this.ref.src) },
        ...(local ? [{ label: t("image.reveal"), run: () => revealImage(this.ref.src) }] : []),
      ],
    });
  }

  /** 图片不是文字：点它不该把光标塞进来。 */
  override ignoreEvent(): boolean {
    return true;
  }
}
