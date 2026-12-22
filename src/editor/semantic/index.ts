import {
  Annotation,
  EditorSelection,
  EditorState,
  Prec,
  Transaction,
  type Extension,
} from "@codemirror/state";
import { EditorView, ViewPlugin, keymap } from "@codemirror/view";
import { silentJump } from "../silent";
import {
  canonicalPos,
  canonicalSelection,
  lineEdge,
  moveByCharacter,
  selectionIsCanonical,
} from "./caret";
import {
  deleteBackwardPlan,
  deleteForwardPlan,
  deleteSelectionPlan,
  replaceSelectionPlan,
  spacePlan,
  splitPlan,
  type EditPlan,
} from "./plan";
import type { PreviewLevel } from "../marks";

const NORMALIZED = Annotation.define<boolean>();

function dispatchPlan(view: EditorView, plan: EditPlan, userEvent: string): void {
  view.dispatch({
    changes: plan.changes,
    selection: EditorSelection.single(plan.selection.anchor, plan.selection.head),
    scrollIntoView: true,
    userEvent,
  });
}

function runSplit(view: EditorView): boolean {
  const { state } = view;
  const range = state.selection.main;
  if (range.from !== range.to) return false;
  const plan = splitPlan(state, range.head);
  if (!plan) return false;
  dispatchPlan(view, plan, "input");
  return true;
}

function runDelete(view: EditorView, direction: "backward" | "forward"): boolean {
  const { state } = view;
  const range = state.selection.main;
  const plan =
    range.from !== range.to
      ? deleteSelectionPlan(state, canonicalPos(state, range.from), canonicalPos(state, range.to))
      : direction === "backward"
        ? deleteBackwardPlan(state, range.head)
        : deleteForwardPlan(state, range.head);
  if (!plan) return false;
  dispatchPlan(view, plan, `delete.${direction}`);
  return true;
}

function runMove(view: EditorView, delta: number, extend: boolean): boolean {
  const { state } = view;
  const range = state.selection.main;
  if (!extend && range.from !== range.to) {
    const target = delta < 0 ? range.from : range.to;
    view.dispatch({ selection: EditorSelection.single(target), userEvent: "select" });
    return true;
  }
  const target = moveByCharacter(state, range.head, delta);
  if (target === null) return false;
  const selection = extend
    ? EditorSelection.single(range.anchor, target)
    : EditorSelection.single(target);
  view.dispatch({ selection, userEvent: "select" });
  return true;
}

function runEdge(view: EditorView, edge: "start" | "end", extend: boolean): boolean {
  const { state } = view;
  const range = state.selection.main;
  const target = lineEdge(state, range.head, edge);
  if (target === null) return false;
  const selection = extend
    ? EditorSelection.single(range.anchor, target)
    : EditorSelection.single(target);
  view.dispatch({ selection, userEvent: "select" });
  return true;
}

function wysiwygKeys(): Extension {
  const arrow = (key: string, delta: number, extend: boolean) => ({
    key,
    run: (view: EditorView) => runMove(view, delta, extend),
  });
  const edge = (key: string, where: "start" | "end", extend: boolean) => ({
    key,
    run: (view: EditorView) => runEdge(view, where, extend),
  });
  return Prec.highest(
    keymap.of([
      { key: "Enter", run: runSplit },
      { key: "Backspace", run: (view) => runDelete(view, "backward") },
      { key: "Delete", run: (view) => runDelete(view, "forward") },
      arrow("ArrowLeft", -1, false),
      arrow("ArrowRight", 1, false),
      arrow("Shift-ArrowLeft", -1, true),
      arrow("Shift-ArrowRight", 1, true),
      edge("Home", "start", false),
      edge("End", "end", false),
      edge("Shift-Home", "start", true),
      edge("Shift-End", "end", true),
    ]),
  );
}

function hybridKeys(): Extension {
  return Prec.highest(keymap.of([{ key: "Enter", run: runSplit }]));
}

/** 输入法组合期间不动选区，否则会打断拼音候选。 */
function composing(tr: Transaction): boolean {
  return tr.isUserEvent("input.type.compose");
}

function normalizeFilter(): Extension {
  return EditorState.transactionFilter.of((tr) => {
    if (tr.docChanged || !tr.selection || composing(tr) || tr.annotation(NORMALIZED)) return tr;
    if (selectionIsCanonical(tr.startState, tr.selection)) return tr;
    const selection = canonicalSelection(tr.startState, tr.selection);
    const silent = tr.annotation(silentJump);
    const userEvent = tr.annotation(Transaction.userEvent);
    return {
      selection,
      effects: tr.effects,
      scrollIntoView: tr.scrollIntoView,
      annotations: [
        NORMALIZED.of(true),
        ...(silent !== undefined ? [silentJump.of(silent)] : []),
        ...(userEvent !== undefined ? [Transaction.userEvent.of(userEvent)] : []),
      ],
    };
  });
}

/** 替换选区时走语义计划：继承首字符格式，空的标记一并收走。 */
function replaceInput(): Extension {
  return EditorView.inputHandler.of((view, from, to, text) => {
    if (view.composing || text.includes("\n")) return false;
    const { state } = view;
    if (from === to) {
      if (!/^\s+$/.test(text)) return false;
      const plan = spacePlan(state, from, text);
      if (!plan) return false;
      view.dispatch({
        changes: plan.changes,
        selection: EditorSelection.single(plan.selection.anchor, plan.selection.head),
        userEvent: "input.type",
      });
      return true;
    }
    const plan = replaceSelectionPlan(
      state,
      canonicalPos(state, from),
      canonicalPos(state, to),
      text,
    );
    if (!plan) return false;
    view.dispatch({
      changes: plan.changes,
      selection: EditorSelection.single(plan.selection.anchor, plan.selection.head),
      userEvent: "input.type",
    });
    return true;
  });
}

/** 初始光标可能停在标题 / 列表前缀之前，挂载后补一次规范化。 */
function initialCaret(): Extension {
  return ViewPlugin.define((view) => {
    let alive = true;
    const fix = () => {
      queueMicrotask(() => {
        if (!alive) return;
        const state = view.state;
        if (selectionIsCanonical(state, state.selection)) return;
        view.dispatch({
          selection: canonicalSelection(state, state.selection),
          userEvent: "select",
        });
      });
    };
    fix();
    return {
      update(update) {
        const history = update.transactions.some(
          (tr) => tr.isUserEvent("undo") || tr.isUserEvent("redo"),
        );
        if (history) fix();
      },
      destroy() {
        alive = false;
      },
    };
  });
}

/** 语义编辑层：wysiwyg 启用完整的光标规范化与操作；
 *  混合模式保留标记可编辑，只同步"回车拆行不破坏行内格式"。 */
export function semanticEditing(level: PreviewLevel): Extension {
  if (level === "hybrid") return [hybridKeys()];
  return [normalizeFilter(), replaceInput(), wysiwygKeys(), initialCaret()];
}
