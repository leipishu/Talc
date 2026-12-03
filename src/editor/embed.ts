import { convertFileSrc } from "@tauri-apps/api/core";
import { syntaxTree } from "@codemirror/language";
import { WidgetType } from "@codemirror/view";
import type { EditorView } from "@codemirror/view";
import type { EditorState } from "@codemirror/state";
import type { SyntaxNode } from "@lezer/common";
import { isDesktop } from "../ipc/desktop";
import type { Clip } from "./marks";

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

/** 仓库根：相对路径都按它来解析。由编辑器在切仓库时写入。 */
let assetRoot = "";

export function setAssetRoot(root: string | null): void {
  assetRoot = (root ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
}

/** 相对路径 → 可加载的地址。远程地址与 data URL 原样返回。 */
export function resolveAsset(src: string): string {
  if (/^(?:https?:|data:|blob:|asset:)/i.test(src)) return src;

  const absolute = /^(?:[a-zA-Z]:\/|\/)/.test(src) ? src : `${assetRoot}/${src}`;
  const path = absolute.replace(/\\/g, "/").replace(/\/{2,}/g, "/");
  return isDesktop ? convertFileSrc(path) : path;
}

/** 加载不出来时露出来的小胶囊：只写文件名，不再把语法摆回正文里。 */
function missing(name: string): HTMLElement {
  const chip = document.createElement("span");
  chip.className = "cm-embed__miss";
  const file = name.split("/").pop() ?? name;
  chip.textContent = file || "图片";
  return chip;
}

/** 图片本体。加载失败就换成胶囊——宁可少一张图，也不把 `![](…)` 露出来。 */
export class EmbedWidget extends WidgetType {
  constructor(
    private readonly src: string,
    private readonly alt: string,
  ) {
    super();
  }

  override eq(other: EmbedWidget): boolean {
    return other.src === this.src && other.alt === this.alt;
  }

  override toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement("span");
    wrap.className = "cm-embed";

    const img = document.createElement("img");
    img.alt = this.alt;
    img.loading = "lazy";
    img.src = resolveAsset(this.src);
    // 图片解码完才知道自己多高，高度图必须重算，否则后面的行全部偏位
    img.addEventListener("load", () => view.requestMeasure());
    img.addEventListener("error", () => {
      wrap.replaceChildren(missing(this.alt || this.src));
      view.requestMeasure();
    });

    wrap.appendChild(img);
    return wrap;
  }

  /** 图片不是文字：点它不该把光标塞进来。 */
  override ignoreEvent(): boolean {
    return true;
  }
}
