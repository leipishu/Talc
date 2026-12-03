import { Decoration } from "@codemirror/view";

/** 行装饰与标记装饰按 class 缓存成常量。
 *
 *  以前每个语法节点每次重算都 `new` 一个 Decoration：一篇 3000 行的文章，
 *  每敲一个字要分配几百个对象，RangeSet 比对新旧集合时也认不出"同一个装饰"。
 *  缓存之后同一份装饰在整个应用里只有一个引用，增量重算才能真正便宜。
 *
 *  这里单独成模块是为了让 inline.ts 与 livePreview.ts 共用同一份缓存，
 *  又不至于互相 import 成环。 */
const LINES = new Map<string, Decoration>();
const MARKS = new Map<string, Decoration>();

export function lineOf(cls: string): Decoration {
  let deco = LINES.get(cls);
  if (!deco) {
    deco = Decoration.line({ class: cls });
    LINES.set(cls, deco);
  }
  return deco;
}

export function markOf(cls: string): Decoration {
  let deco = MARKS.get(cls);
  if (!deco) {
    deco = Decoration.mark({ class: cls });
    MARKS.set(cls, deco);
  }
  return deco;
}

/** 隐藏一个行内标记（`**`、`` ` ``、`[]()` 之类）。 */
export const HIDE = Decoration.replace({});
