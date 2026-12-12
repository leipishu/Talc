import { syntaxTree } from "@codemirror/language";
import { WidgetType } from "@codemirror/view";
import type { EditorView } from "@codemirror/view";
import type { EditorState } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import type { Clip } from "./marks";
import { assetLabel, assetPathOf, decodeUrl, resolveAsset } from "./assets";
import { failCard } from "./imageFail";
import { openImageDialog } from "../app/imageDialog";
import { revealImage } from "../app/imageDelete";
import { t } from "../i18n";
import { openCustomMenu } from "../ui/shell/menu";
import { copyText } from "../ui/shell/menuParts";

/** 一条图片引用：文档里的位置、图片地址、说明文字。 */
export interface Embed {
  from: number;
  to: number;
  src: string;
  alt: string;
}

/** 认三种写法，都是"整段换成图片，一个字符都不留"：
 *  - `![说明](路径)`（标准 markdown）
 *  - `![[路径]]` / `![[路径|说明]]`（双链笔记的嵌入写法）
 *  - `@image#1:路径`（剪贴板图片落到正文里的写法） */
const RULES: {
  test: string;
  re: RegExp;
  src: (match: RegExpExecArray) => string;
  alt: (match: RegExpExecArray) => string;
}[] = [
  {
    test: "![",
    re: /!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g,
    src: (match) => match[2],
    alt: (match) => match[1],
  },
  {
    test: "![[",
    re: /!\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g,
    src: (match) => match[1].trim(),
    alt: (match) => (match[2] ?? match[1]).trim(),
  },
  {
    test: "@image#",
    re: /@image#\d+:\s*([^\s)\]}]+)/g,
    src: (match) => match[1],
    alt: () => "",
  },
];

/** 代码里的 `![](x)` 是示例文本，不该变成图片。 */
const CODE_NODES = new Set(["FencedCode", "CodeBlock", "InlineCode", "CodeText"]);

function inCode(state: EditorState, pos: number): boolean {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
  while (node) {
    if (CODE_NODES.has(node.name)) return true;
    node = node.parent;
  }
  return false;
}

/** 扫描这个窗口里的图片引用。按行扫而不是按语法树走：
 *  后两种写法在 markdown 里只是普通文字，语法树根本不会给节点。 */
export function scanEmbeds(state: EditorState, clip: Clip): Embed[] {
  const out: Embed[] = [];
  const first = state.doc.lineAt(clip.from).number;
  const last = state.doc.lineAt(Math.min(clip.to, state.doc.length)).number;

  for (let number = first; number <= last; number++) {
    const line = state.doc.line(number);
    // 绝大多数行里没有图片，先做一次子串判断再跑正则
    if (!line.text.includes("![") && !line.text.includes("@image#")) continue;

    for (const rule of RULES) {
      if (!line.text.includes(rule.test)) continue;
      rule.re.lastIndex = 0;
      let match: RegExpExecArray | null = rule.re.exec(line.text);
      while (match) {
        const from = line.from + match.index;
        if (!inCode(state, from)) {
          out.push({
            from,
            to: from + match[0].length,
            src: rule.src(match),
            alt: rule.alt(match),
          });
        }
        match = rule.re.exec(line.text);
      }
    }
  }
  return out;
}

/** 图片本体。加载失败就换成占位卡：写明"这里有一张图、为什么没出来"，
 *  并允许重载——以前只留一个文件名胶囊，用户既不知道原因也没法重试。 */
export class EmbedWidget extends WidgetType {
  constructor(
    private readonly src: string,
    private readonly alt: string,
    private readonly from: number,
    private readonly to: number,
  ) {
    super();
  }

  override eq(other: EmbedWidget): boolean {
    return (
      other.src === this.src &&
      other.alt === this.alt &&
      other.from === this.from &&
      other.to === this.to
    );
  }

  override toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement("span");
    wrap.className = "cm-embed";
    // 原生 tooltip：图床地址里的百分号转义解成可读的样子
    wrap.title = decodeUrl(this.src);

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
      img.alt = this.alt;
      img.loading = "lazy";
      img.src = resolveAsset(this.src);
      // 图片解码完才知道自己多高，高度图必须重算，否则后面的行全部偏位
      img.addEventListener("load", () => view.requestMeasure());
      img.addEventListener("error", () => {
        wrap.replaceChildren(
          failCard({
            src: this.src,
            alt: this.alt,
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
      from: this.from,
      to: this.to,
      src: this.src,
      alt: this.alt,
      intent,
    });
  }

  private menu(view: EditorView, x: number, y: number): void {
    const local = assetPathOf(this.src) !== null;
    openCustomMenu({
      x,
      y,
      title: assetLabel(this.src) || this.alt,
      items: [
        { label: t("image.editTitle"), run: () => this.open(view) },
        { label: t("image.delete"), danger: true, run: () => this.open(view, "delete") },
        { label: t("ctx.copyPath"), run: () => void copyText(this.src) },
        ...(local ? [{ label: t("image.reveal"), run: () => revealImage(this.src) }] : []),
      ],
    });
  }

  /** 图片不是文字：点它不该把光标塞进来。 */
  override ignoreEvent(): boolean {
    return true;
  }
}
