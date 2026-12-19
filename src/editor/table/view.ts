/** 表格 widget：GFM 与 HTML 两种语法共用一套渲染与交互。
 *
 *  以前这里是两个组件：`TableWidget`（可编辑、只能单格）与 `HtmlTableWidget`
 *  （能拖选合并、整表只读）。合成一个之后，"合并过的表格不能改字"这个洞就没有了。
 *
 *  widget 只做装配：建 DOM、接事件、接工具条。几何在 `grid.ts`，
 *  命令在 `commands.ts`，提交在 `session.ts`。 */

import { WidgetType } from "@codemirror/view";
import type { EditorView } from "@codemirror/view";
import { buildTable } from "./cells";
import { attachInput, restoreCaret } from "./input";
import { buildBar } from "./bar";
import { attachMenu } from "./menu";
import { paint } from "./session";
import type { TableCtx } from "./session";
import { single } from "./selection";
import type { TableGrid } from "./grid";
import type { TableLinkOptions } from "./inline";

export interface TableWidgetInit {
  syntax: "gfm" | "html";
  from: number;
  to: number;
  source: string;
  links: TableLinkOptions;
}

export class TableWidget extends WidgetType {
  constructor(
    readonly grid: TableGrid,
    readonly init: TableWidgetInit,
  ) {
    super();
  }

  /** 源码一变就重画：文本与跨度都可能变了，DOM 必须跟着换。
   *  切标签 / 切视图时路径、双链解析与左键口径也变了，同样不能复用旧 DOM。 */
  override eq(other: TableWidget): boolean {
    const a = this.init;
    const b = other.init;
    return (
      a.from === b.from &&
      a.to === b.to &&
      a.source === b.source &&
      a.links.editable === b.links.editable &&
      a.links.path === b.links.path &&
      a.links.wiki === b.links.wiki
    );
  }

  /** 表格内部的事件一律自己处理，编辑器不要插一脚。 */
  override ignoreEvent(): boolean {
    return true;
  }

  override toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "cm-table";
    wrap.dataset.syntax = this.init.syntax;

    // 横向滚动交给内层：外层要留纵向 padding 当间距，滚动条不能被推到间距下面
    const scroll = document.createElement("div");
    scroll.className = "cm-table__scroll";
    const table = buildTable(this.grid, this.init.links);
    scroll.append(table);
    wrap.append(scroll);

    const ctx: TableCtx = {
      view,
      wrap,
      table,
      grid: this.grid,
      syntax: this.init.syntax,
      links: this.init.links,
      selection: single({ row: 0, col: 0 }),
      from: this.init.from,
      to: this.init.to,
      dead: false,
    };

    wrap.append(buildBar(ctx));
    attachInput(ctx);
    attachMenu(ctx);
    paint(ctx);
    restoreCaret(ctx);
    return wrap;
  }
}
