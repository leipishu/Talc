import type { EditorState, Line } from "@codemirror/state";
import { scanContainers } from "../../doc/containers";
import { containerEnabledFacet, previewLevelFacet } from "../marks";
import { boundaryOf, isPlainContext } from "./caret";
import { lineModel, type LineModel, type MarkSpan, type Unit } from "./inline";
import { exitPrefix, parsePrefix, prefixOf, type PrefixInfo } from "./prefix";
import type { EditPlan, TextChange } from "./plan";

/** 空块行退出一层：先脱列表 / 引用前缀，退无可退时（且允许时）再考虑 `:::` 容器。
 *  Word 习惯——空列表项或空引用行再按一次回车 / 退格即退出，不留下悬挂标记。
 *  `allowContainer` 只给 Enter 开：退格时把闭合行前移会让光标前跳，反直觉。 */
export function exitBlockPlan(
  state: EditorState,
  line: Line,
  model: LineModel,
  allowContainer: boolean,
): EditPlan | null {
  if (model.units.length !== 0) return null;
  const exit = exitPrefix(prefixOf(model));
  if (exit !== null) {
    const caret = line.from + exit.length;
    return {
      changes: [{ from: line.from, to: model.prefixEnd, insert: exit }],
      selection: { anchor: caret, head: caret },
    };
  }
  // `:::` 容器：空行紧邻闭合行时，把闭合行前移到该空行并离开容器
  if (
    allowContainer &&
    state.facet(previewLevelFacet) === "wysiwyg" &&
    state.facet(containerEnabledFacet) &&
    line.text.trim() === ""
  ) {
    const block = scanContainers(state).find((item) => line.number + 1 === item.closeLine);
    if (block) {
      const close = state.doc.line(block.closeLine);
      const to = close.to < state.doc.length ? close.to + 1 : close.to;
      const insert = `${state.sliceDoc(close.from, close.to)}\n`;
      const caret = line.from + insert.length;
      return {
        changes: [{ from: line.from, to, insert }],
        selection: { anchor: caret, head: caret },
      };
    }
  }
  return null;
}

interface SplitArgs {
  state: EditorState;
  prefix: PrefixInfo;
  left: Unit[];
  right: Unit[];
  leftMarks: MarkSpan[];
  rightMarks: MarkSpan[];
  continuing: MarkSpan[];
  boundary: number;
}

function splitAtStart(args: SplitArgs): EditPlan {
  const { prefix, right, rightMarks } = args;
  const start =
    rightMarks.length > 0 ? Math.min(...rightMarks.map((mark) => mark.openFrom)) : right[0].from;
  const existingOpen = rightMarks.reduce((sum, mark) => sum + mark.openText.length, 0);
  const insert = `\n${prefix.newPrefix}`;
  const caret = start + insert.length + existingOpen;
  return {
    changes: [{ from: start, to: start, insert }],
    selection: { anchor: caret, head: caret },
  };
}

function splitMarks(args: SplitArgs): EditPlan {
  const { state, prefix, left, right, leftMarks, rightMarks, continuing } = args;
  const closers = continuing
    .slice()
    .reverse()
    .map((mark) => mark.closeText)
    .join("");
  const openers = continuing.map((mark) => mark.openText).join("");
  const leftLast = left[left.length - 1];
  const rightFirst = right[0];
  const isSpace = (unit: Unit) => state.sliceDoc(unit.from, unit.to).trim().length === 0;
  const leftCore = [...left].reverse().find((unit) => !isSpace(unit));
  const rightCore = right.find((unit) => !isSpace(unit));
  const leftWsInside =
    isSpace(leftLast) && leftLast.marks.some((mark) => continuing.includes(mark));
  const rightWsInside =
    rightFirst !== undefined &&
    isSpace(rightFirst) &&
    rightFirst.marks.some((mark) => continuing.includes(mark));
  const closingLeft = leftMarks.filter((mark) => !continuing.includes(mark));
  let at = leftLast.to + closingLeft.reduce((sum, mark) => sum + mark.closeText.length, 0);
  if (leftWsInside && leftCore) at = leftCore.to;

  // 强调标记不能紧贴空白：分界处的空格留在新行开头、开标记放到空格之后（以及右侧新格式的标记之前）
  const moveOpeners = (leftWsInside || rightWsInside) && rightCore !== undefined;
  const inlineOpeners = moveOpeners ? "" : openers;
  const insert = `${closers}\n${prefix.newPrefix}${inlineOpeners}`;
  const changes: TextChange[] = [{ from: at, to: at, insert }];
  if (moveOpeners && rightCore) {
    const openAt = Math.min(
      rightCore.from,
      ...rightCore.marks.filter((mark) => !continuing.includes(mark)).map((mark) => mark.openFrom),
    );
    changes.push({ from: openAt, to: openAt, insert: openers });
    changes.sort((a, b) => a.from - b.from);
    const caret = rightCore.from + insert.length + openers.length;
    return { changes, selection: { anchor: caret, head: caret } };
  }
  const rightOpen = rightMarks.reduce((sum, mark) => sum + mark.openText.length, 0);
  const caret = at + closers.length + 1 + prefix.newPrefix.length + rightOpen;
  return { changes, selection: { anchor: caret, head: caret } };
}

/** 回车：在光标处拆行，跨行的行内格式在两侧各自闭合、重新打开。
 *  加粗中间回车会得到两个加粗行，而不是一行半截标记。 */
export function splitPlan(state: EditorState, pos: number): EditPlan | null {
  if (!isPlainContext(state, pos)) return null;
  const line = state.doc.lineAt(pos);
  const model = lineModel(state, line);
  const prefix = parsePrefix(prefixOf(model));
  const units = model.units;
  const boundary = boundaryOf(model, pos);

  if (units.length === 0) {
    const exit = exitBlockPlan(state, line, model, true);
    if (exit) return exit;
    const at = line.to;
    const insert = `\n${prefix.newPrefix}`;
    const caret = at + insert.length;
    return { changes: [{ from: at, to: at, insert }], selection: { anchor: caret, head: caret } };
  }

  const left = units.slice(0, boundary);
  const right = units.slice(boundary);
  const leftMarks = left.length > 0 ? left[left.length - 1].marks : [];
  const rightMarks = right.length > 0 ? right[0].marks : [];
  const splittable = (mark: MarkSpan) => mark.kind !== "autolink";
  // 自动链接 `<url>` 从中间拆开没有合法写法，交回默认行为
  if (leftMarks.some((mark) => mark.kind === "autolink" && rightMarks.includes(mark))) return null;
  const continuing = leftMarks.filter((mark) => splittable(mark) && rightMarks.includes(mark));
  const args: SplitArgs = {
    state,
    prefix,
    left,
    right,
    leftMarks,
    rightMarks,
    continuing,
    boundary,
  };
  return boundary === 0 ? splitAtStart(args) : splitMarks(args);
}
