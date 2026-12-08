import { Show, createSignal, onCleanup, onMount } from "solid-js";
import { composeBlock, parseBlock, type ExtKind } from "../../ext/blockSource";
import { t, type MessageKey } from "../../i18n";
import { IconX } from "../icons";
import { CanvasPane } from "./CanvasPane";
import { MathPane } from "./MathPane";
import { MermaidPane } from "./MermaidPane";
import { closeExtEditor, type ExtEdit } from "./store";
import { Button } from "../kit/core/Button";
import { IconButton } from "../kit/core/IconButton";
import "./ext.css";

const TITLES: Record<ExtKind, MessageKey> = {
  math: "ext.title.math",
  mermaid: "ext.title.mermaid",
  canvas: "ext.title.canvas",
};

/** 三种扩展块共用一个弹窗：左边编辑，右边（或下方）实时预览。
 *  确认才写回文档，取消等于没打开过。 */
/** Esc 关闭、Ctrl/Cmd+Enter 保存。捕获阶段拦下：外壳也听 Esc（退出沉浸）。 */
function useDialogKeys(close: () => void, save: () => void): void {
  onMount(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close();
        return;
      }
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", onKey, true);
    onCleanup(() => window.removeEventListener("keydown", onKey, true));
  });
}

export function ExtEditor(props: { edit: ExtEdit }) {
  const [draft, setDraft] = createSignal(parseBlock(props.edit.kind, props.edit.source));
  const close = () => closeExtEditor();
  const save = () => {
    props.edit.apply(composeBlock(props.edit.kind, draft()));
    close();
  };

  useDialogKeys(close, save);

  return (
    <div class="sheet ext-sheet" onClick={close}>
      <div
        class="ext-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={t(TITLES[props.edit.kind])}
        onClick={(event) => event.stopPropagation()}
      >
        <header class="ext-dialog__head">
          <h2>{t(TITLES[props.edit.kind])}</h2>
          <IconButton label={t("ext.cancel")} onClick={close}>
            <IconX size={12} />
          </IconButton>
        </header>

        <div class="ext-dialog__body">
          <Show when={props.edit.kind === "math"}>
            <MathPane value={draft()} onInput={setDraft} initial={props.edit.initialMode} />
          </Show>
          <Show when={props.edit.kind === "mermaid"}>
            <MermaidPane value={draft()} onInput={setDraft} initial={props.edit.initialMode} />
          </Show>
          <Show when={props.edit.kind === "canvas"}>
            <CanvasPane value={draft()} onInput={setDraft} />
          </Show>
        </div>

        <footer class="ext-dialog__foot">
          <span class="ext-dialog__hint">{t("ext.dialogHint")}</span>
          <Button size="sm" onClick={close}>
            {t("ext.cancel")}
          </Button>
          <Button size="sm" tone="accent" onClick={save}>
            {t(props.edit.source ? "ext.save" : "ext.insert")}
          </Button>
        </footer>
      </div>
    </div>
  );
}
