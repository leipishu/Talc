import { For, Show } from "solid-js";
import type { EditorView } from "@codemirror/view";
import { settings, type MenuItemId } from "../../app/settings";
import { CALLOUT_KINDS } from "../../doc/callouts";
import { CONTAINER_KINDS } from "../../doc/containers";
import { calloutAt, containerAt, setCalloutKind, setContainerKind } from "../../editor/calloutEdit";
import { activeFormats } from "../../editor/kit/activeFormats";
import { calloutEnabledFacet, containerEnabledFacet } from "../../editor/marks";
import { runFormat } from "../../editor/format";
import type { FormatAction } from "../../editor/format";
import { t, type MessageKey } from "../../i18n";
import { calloutLabels, containerLabels } from "../../i18n/callouts";
import { selectionPayload, writePayload } from "../../editor/copy/clipboard";
import { Item, Section } from "./menuParts";
import { BLOCK_ENTRIES, EDIT_ENTRIES, INLINE_ENTRIES } from "./menuCatalog";
import type { FormatEntry } from "./menuCatalog";

/** 选区与它的视图一起返回：剪切/复制要拿文本，粘贴/格式要拿视图。 */
function hit(view: EditorView | null): { view: EditorView; from: number; to: number } | null {
  const range = view?.state.selection.main;
  return view && range && !range.empty ? { view, from: range.from, to: range.to } : null;
}

interface SectionProps {
  view: EditorView | null;
  on: (id: MenuItemId) => boolean;
  run: (action: () => void) => () => void;
}

/** "编辑"那一节：剪切/复制只在有选区时出现。 */
function EditSection(props: SectionProps) {
  const copy = () => {
    const span = hit(props.view);
    if (!span) return;
    const payload = selectionPayload(span.view);
    if (payload) void writePayload(payload);
  };

  const cut = () => {
    const span = hit(props.view);
    if (!span) return;
    const payload = selectionPayload(span.view);
    if (!payload) return;
    void writePayload(payload);
    span.view.dispatch(span.view.state.replaceSelection(""));
  };

  const paste = () => {
    void navigator.clipboard.readText().then((clip) => {
      const view = props.view;
      if (clip && view) view.dispatch(view.state.replaceSelection(clip));
    });
  };

  const selectAll = () => {
    const view = props.view;
    if (view) view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
  };

  return (
    <>
      <Section title={t("ctx.section.edit")} />
      <Show when={props.on("cut") && hit(props.view)}>
        <Item label={t("ctx.cut")} run={props.run(cut)} />
      </Show>
      <Show when={props.on("copy") && hit(props.view)}>
        <Item label={t("ctx.copy")} run={props.run(copy)} />
      </Show>
      <Show when={props.on("paste")}>
        <Item label={t("ctx.paste")} run={props.run(paste)} />
      </Show>
      <Show when={props.on("selectAll")}>
        <Item label={t("ctx.selectAll")} run={props.run(selectAll)} />
      </Show>
    </>
  );
}

/** 右键落在提示块里时给"修改类型"：五种类型平铺，当前类型点亮。 */
function CalloutSection(props: {
  view: EditorView;
  pos: number | null;
  run: (action: () => void) => () => void;
}) {
  const at = calloutAt(props.view.state, props.pos ?? props.view.state.selection.main.head);
  if (!at) return null;
  const labels = calloutLabels();
  return (
    <>
      <Section title={t("ctx.section.callout")} />
      <For each={CALLOUT_KINDS}>
        {(kind) => (
          <Item
            label={labels[kind]}
            on={kind === at.kind}
            run={props.run(() => setCalloutKind(props.view, kind, at.lineFrom))}
          />
        )}
      </For>
    </>
  );
}

/** 右键落在 VitePress `:::` 容器里时给"修改类型"。 */
function ContainerSection(props: {
  view: EditorView;
  pos: number | null;
  run: (action: () => void) => () => void;
}) {
  const at = containerAt(props.view.state, props.pos ?? props.view.state.selection.main.head);
  if (!at) return null;
  const labels = containerLabels();
  return (
    <>
      <Section title={t("ctx.section.callout")} />
      <For each={CONTAINER_KINDS}>
        {(kind) => (
          <Item
            label={labels[kind]}
            on={kind === at.kind}
            run={props.run(() => setContainerKind(props.view, kind, at.openFrom))}
          />
        )}
      </For>
    </>
  );
}

/** 编辑器里的右键菜单。有选区时多给剪切/复制，以及两节格式动作——
 *  "选中一段再右键"是这个应用里最常走的路径。
 *
 *  显示哪些项由设置里的逐项开关决定（`settings().editor.formatItems`，与顶部工具栏同一份）；
 *  已经应用的格式染强调色，再点一次是剥离。 */
export function EditorMenu(props: {
  view: EditorView | null;
  pos?: number | null;
  onDone: () => void;
}) {
  const on = (id: MenuItemId): boolean => settings().editor.formatItems[id];
  const active = (): Set<FormatAction> =>
    props.view ? activeFormats(props.view.state) : new Set<FormatAction>();

  const run = (action: () => void) => () => {
    action();
    props.onDone();
  };

  const section = (title: MessageKey, entries: FormatEntry[]) => (
    <>
      <Section title={t(title)} />
      <For each={entries.filter((entry) => on(entry.id))}>
        {(entry) => (
          <Item
            label={t(entry.label)}
            on={active().has(entry.id)}
            run={run(() => runFormat(props.view, entry.id))}
          />
        )}
      </For>
    </>
  );

  const callout =
    props.view && props.view.state.facet(calloutEnabledFacet) ? (
      <CalloutSection view={props.view} pos={props.pos ?? null} run={run} />
    ) : null;
  const container =
    props.view && props.view.state.facet(containerEnabledFacet) ? (
      <ContainerSection view={props.view} pos={props.pos ?? null} run={run} />
    ) : null;

  return (
    <>
      <Show when={EDIT_ENTRIES.some((entry) => on(entry.id))}>
        <EditSection view={props.view} on={on} run={run} />
      </Show>
      {callout}
      {container}
      <Show when={INLINE_ENTRIES.some((entry) => on(entry.id))}>
        {section("ctx.section.format", INLINE_ENTRIES)}
      </Show>
      <Show when={BLOCK_ENTRIES.some((entry) => on(entry.id))}>
        {section("ctx.section.block", BLOCK_ENTRIES)}
      </Show>
    </>
  );
}
