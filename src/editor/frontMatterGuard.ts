import {
  Annotation,
  ChangeSet,
  EditorSelection,
  EditorState,
  Transaction,
  type Extension,
  type Text,
} from "@codemirror/state";
import { FRONT_MATTER_WRITE } from "../doc/frontMatterWrite";
import { frontMatterIn } from "./frontMatterField";
import { silentJump } from "./silent";

/** 直观与混合两档把 front-matter 整块折起来交给属性面板管，主编辑区里
 *  就不该有任何操作能改到它。这里在事务层兜底：
 *
 *  - 落进禁区（见 `protectedPrefix`）的改动整条丢弃——在正文开头按退格删不掉
 *    收尾的 `---`，选区拖到顶上也不会把格式写进元数据；
 *  - 落进禁区的光标夹回正文开头——鼠标点在折叠块上、方向键往上走、
 *    全选、从源码模式带着块里的光标切过来，都落在正文第一行行首。
 *
 *  属性面板、外部重载、快照恢复这类"整篇替换"本来就要改 front-matter，
 *  它们的事务带着 `FRONT_MATTER_WRITE` 标记，只有这类事务能穿过这道门。 */

/** 主编辑区的禁区长度：front-matter 整块，连同收尾 `---` 后面那个换行。
 *  换行也算禁区——不算的话，在正文第一行按退格会把正文并到收尾的 `---` 上。
 *  没有 front-matter 时是 0。 */
export function protectedPrefix(doc: Text): number {
  const front = frontMatterIn(doc);
  if (!front) return 0;
  return front.closing < doc.lines ? doc.line(front.closing + 1).from : doc.length;
}

/** 把落在禁区里的选区端点抬到 `limit`；本来就在正文里就返回 null（不必动）。 */
export function clampToBody(selection: EditorSelection, limit: number): EditorSelection | null {
  if (limit <= 0) return null;
  if (!selection.ranges.some((range) => range.anchor < limit || range.head < limit)) return null;
  const ranges = selection.ranges.map((range) =>
    EditorSelection.range(Math.max(range.anchor, limit), Math.max(range.head, limit)),
  );
  return EditorSelection.create(ranges, selection.mainIndex);
}

/** 改动里有没有哪一条伸进了禁区。位置在 `limit` 上的纯插入不算——那是正文开头。 */
function touchesPrefix(changes: ChangeSet, limit: number): boolean {
  let hit = false;
  changes.iterChanges((from) => {
    if (from < limit) hit = true;
  });
  return hit;
}

/** 重建事务时把认得的标注带上：用户事件决定撤销分组与"正在输入"的判断，
 *  silentJump 决定装饰层要不要把标记翻出来。 */
function carried(tr: Transaction): Annotation<unknown>[] {
  const out: Annotation<unknown>[] = [];
  const userEvent = tr.annotation(Transaction.userEvent);
  if (userEvent !== undefined) out.push(Transaction.userEvent.of(userEvent));
  if (tr.annotation(silentJump)) out.push(silentJump.of(true));
  const history = tr.annotation(Transaction.addToHistory);
  if (history !== undefined) out.push(Transaction.addToHistory.of(history));
  return out;
}

/** 换一份改动与选区重建事务。带 `filter: false`：结果已经是过滤后的样子，
 *  再走一遍过滤器只会原地打转。 */
function rebuild(tr: Transaction, changes: ChangeSet, selection: EditorSelection): Transaction {
  return tr.startState.update({
    changes,
    selection,
    effects: tr.effects,
    scrollIntoView: tr.scrollIntoView,
    annotations: carried(tr),
    filter: false,
  });
}

/** 选区端点整体后移 `delta`（只动落在 `at` 及其之后的）。 */
function shiftFrom(selection: EditorSelection, at: number, delta: number): EditorSelection {
  const ranges = selection.ranges.map((range) =>
    EditorSelection.range(
      range.anchor >= at ? range.anchor + delta : range.anchor,
      range.head >= at ? range.head + delta : range.head,
    ),
  );
  return EditorSelection.create(ranges, selection.mainIndex);
}

/** 收尾 `---` 就是最后一行（文件末尾没有换行）时，在文末打字会直接粘到 `---` 后面，
 *  把收尾分隔符写坏。这里先补一个换行，让正文从新的一行开始。 */
function openTail(tr: Transaction, limit: number): Transaction | null {
  const doc = tr.startState.doc;
  if (doc.length !== limit) return null;
  const front = frontMatterIn(doc);
  if (!front || front.closing !== doc.lines) return null;

  const specs: { from: number; to: number; insert: string }[] = [];
  let added = false;
  tr.changes.iterChanges((from, to, _fromNew, _toNew, inserted) => {
    const text = inserted.toString();
    const atTail = from === limit && to === limit && text.length > 0;
    specs.push({ from, to, insert: atTail ? `\n${text}` : text });
    if (atTail) added = true;
  });
  if (!added) return null;

  const changes = ChangeSet.of(specs, limit);
  const shifted = shiftFrom(tr.newSelection, limit, 1);
  return rebuild(tr, changes, clampToBody(shifted, limit) ?? shifted);
}

/** 返回 `[]` 表示整条事务作废（过滤器把它解析成一次空更新）。 */
function guardEdit(tr: Transaction, limit: number): Transaction | [] {
  if (limit === 0) return tr;
  if (tr.docChanged) {
    if (touchesPrefix(tr.changes, limit)) return [];
    const tail = openTail(tr, limit);
    if (tail) return tail;
  }
  const selection = clampToBody(tr.newSelection, limit);
  return selection ? rebuild(tr, tr.changes, selection) : tr;
}

/** 可信写入（属性面板、整篇替换）可能新建或改动 front-matter：
 *  按新文档重新量一遍禁区，再把映射过来的光标夹回正文。 */
function guardWrite(tr: Transaction): Transaction {
  if (!tr.docChanged) return tr;
  const end = protectedPrefix(tr.newDoc);
  const selection = end > 0 ? clampToBody(tr.newSelection, end) : null;
  return selection ? rebuild(tr, tr.changes, selection) : tr;
}

function guard(tr: Transaction): Transaction | [] {
  if (tr.isUserEvent(FRONT_MATTER_WRITE)) return guardWrite(tr);
  return guardEdit(tr, protectedPrefix(tr.startState.doc));
}

/** 挂进 `livePreview`：只有直观与混合两档生效，源码模式照旧可以直接改元数据。 */
export function frontMatterGuard(): Extension {
  return EditorState.transactionFilter.of((tr) => guard(tr));
}
