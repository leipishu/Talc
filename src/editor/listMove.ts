import { ChangeSet, type Text } from "@codemirror/state";
import {
  orderedBlock,
  orderedIndentOf,
  orderedStart,
  reindent,
  renumberBlock,
  type Block,
  type Edit,
  type OrderedBlock,
} from "./listOrder";

export interface ListDragRange extends Block {
  indent: string;
}

export interface ListMoveTarget {
  pos: number;
  indent: string;
}

export interface ListMoveResult {
  changes: ChangeSet;
  anchor: number;
}

interface RenumberContext {
  original: Text;
  after: Text;
  moved: ChangeSet;
  drag: ListDragRange;
  drop: ListMoveTarget;
  movedStart: number;
  inPlace: boolean;
}

/** 源块里第一条没被拖走的同级行：搬完后靠它定位来源块。 */
function firstSiblingLine(doc: Text, block: OrderedBlock, drag: Block): number | null {
  for (let number = block.first; number <= block.last; number += 1) {
    const line = doc.line(number);
    const inside = line.from >= drag.from && line.from <= drag.to;
    if (!inside && orderedIndentOf(line.text) === block.indent) return line.from;
  }
  return null;
}

/** 目标块的首号：合并进已有列表时沿用那块的首号，新缩进出来的子列表从 1 起。 */
function destinationStart(doc: Text, dest: OrderedBlock, ctx: RenumberContext): number {
  const positions = [ctx.drop.pos, ctx.drop.pos - 1];
  if (ctx.inPlace) positions.push(ctx.drag.from - 1, ctx.drag.to + 1);
  for (const raw of positions) {
    if (raw < 0 || raw > doc.length) continue;
    const block = orderedBlock(doc, Math.min(raw, doc.length));
    if (block && block.indent === dest.indent) return orderedStart(doc, block);
  }
  return 1;
}

/** 搬完之后重排受影响的有序块：来源块保持原首号，目标块按上下文取首号。
 *  所有编辑坐标都基于 `after`，调用方要用 `after.length` 构造 ChangeSet。 */
function renumberEdits(ctx: RenumberContext): Edit[] {
  const source = orderedBlock(ctx.original, ctx.drag.from);
  if (!source) return [];
  const edits: Edit[] = [];
  const seen = new Set<number>();
  const push = (block: OrderedBlock, start: number): void => {
    if (seen.has(block.first)) return;
    seen.add(block.first);
    edits.push(...renumberBlock(ctx.after, block, start));
  };

  const sibling = firstSiblingLine(ctx.original, source, ctx.drag);
  if (sibling !== null) {
    const pos = Math.min(ctx.moved.mapPos(sibling, 1), ctx.after.length);
    const block = orderedBlock(ctx.after, pos);
    if (block && block.indent === source.indent) {
      push(block, orderedStart(ctx.original, source));
    }
  }

  const destPos = Math.max(0, Math.min(ctx.movedStart, ctx.after.length));
  const dest = orderedBlock(ctx.after, destPos);
  if (dest) push(dest, destinationStart(ctx.original, dest, ctx));
  return edits.sort((a, b) => a.from - b.from);
}

function finish(moved: ChangeSet, after: Text, edits: Edit[], anchor: number): ListMoveResult {
  if (edits.length === 0) return { changes: moved, anchor };
  const tail = ChangeSet.of(edits, after.length);
  return { changes: moved.compose(tail), anchor: tail.mapPos(anchor, 1) };
}

/** 原地只改缩进：不搬行，但同样要让编号重新对齐。 */
function planInPlace(doc: Text, drag: ListDragRange, drop: ListMoveTarget): ListMoveResult | null {
  const source = doc.sliceString(drag.from, drag.to);
  const body = reindent(source, drag.indent, drop.indent);
  if (body === source) return null;
  const moved = ChangeSet.of([{ from: drag.from, to: drag.to, insert: body }], doc.length);
  const after = moved.apply(doc);
  const edits = renumberEdits({
    original: doc,
    after,
    moved,
    drag,
    drop,
    movedStart: drag.from,
    inPlace: true,
  });
  return finish(moved, after, edits, drag.from + drop.indent.length);
}

/** 删掉源块时要一起吃掉的换行：最后一行没有尾换行时，吃它前面那个换行。 */
function removalRange(doc: Text, drag: ListDragRange): { from: number; to: number } {
  const trailing = drag.to < doc.length;
  const lastWithoutNewline = !trailing && drag.from > 0;
  return {
    from: lastWithoutNewline ? drag.from - 1 : drag.from,
    to: trailing ? drag.to + 1 : drag.to,
  };
}

/** 插入文本自带换行，保证无论插在行首还是文末都不会与相邻行粘连。 */
function insertedText(doc: Text, body: string, at: number): string {
  if (at !== doc.length) return `${body}\n`;
  const ends = doc.length === 0 || doc.sliceString(doc.length - 1) === "\n";
  return ends ? `${body}\n` : `\n${body}`;
}

function planMove(doc: Text, drag: ListDragRange, drop: ListMoveTarget): ListMoveResult {
  const body = reindent(doc.sliceString(drag.from, drag.to), drag.indent, drop.indent);
  const remove = removalRange(doc, drag);
  const insert = insertedText(doc, body, drop.pos);
  const insertFirst = drop.pos < remove.from;
  const specs = insertFirst
    ? [
        { from: drop.pos, insert },
        { from: remove.from, to: remove.to, insert: "" },
      ]
    : [
        { from: remove.from, to: remove.to, insert: "" },
        { from: drop.pos, insert },
      ];
  const moved = ChangeSet.of(specs, doc.length);
  const after = moved.apply(doc);
  const insertAt = insertFirst ? drop.pos : drop.pos - (remove.to - remove.from);
  const movedStart = insertAt + (insert.startsWith(body) ? 0 : 1);
  const edits = renumberEdits({
    original: doc,
    after,
    moved,
    drag,
    drop,
    movedStart,
    inPlace: false,
  });
  return finish(moved, after, edits, movedStart + drop.indent.length);
}

/** 把拖动的整段列表搬到落点：删除、插入、缩进、有序编号重排合成一个 ChangeSet。
 *  落点落在自己这一段里时只改缩进；没有实际变化返回 null。 */
export function planListMove(
  doc: Text,
  drag: ListDragRange,
  drop: ListMoveTarget,
): ListMoveResult | null {
  // 文末最后一行没有尾换行时，删除范围会多带上前一个换行；落点紧贴它前面的
  // 空行也属于"原地"，否则删除与插入会落在同一点上。
  const start = drag.to === doc.length && drag.from > 0 ? drag.from - 1 : drag.from;
  if (drop.pos >= start && drop.pos <= drag.to + 1) return planInPlace(doc, drag, drop);
  return planMove(doc, drag, drop);
}
