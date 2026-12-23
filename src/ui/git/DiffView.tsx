import { Show, onCleanup, onMount } from "solid-js";
import { t } from "../../i18n";
import { IconX } from "../icons";
import { Dialog } from "../kit/overlay/Dialog";
import { DiffBody } from "./DiffBody";
import { CommitBody } from "./CommitBody";
import type { CommitSheetState, DiffSheetState, SheetState } from "./sheet";

export type { CommitSheetState, DiffSheetState, SheetState } from "./sheet";

function SheetHead(props: { state: SheetState; onClose: () => void; onBack: () => void }) {
  const title = () =>
    props.state.kind === "commit" ? props.state.detail.subject : props.state.title;
  const stats = () =>
    props.state.kind === "diff"
      ? { add: props.state.diff.add, del: props.state.diff.del }
      : {
          add: props.state.detail.files.reduce((sum, file) => sum + file.add, 0),
          del: props.state.detail.files.reduce((sum, file) => sum + file.del, 0),
        };

  return (
    <header class="gitsheet__head">
      <Show when={props.state.kind === "diff" && props.state.back}>
        <button class="gitsheet__back" onClick={props.onBack} title={t("git.back")}>
          ←
        </button>
      </Show>
      <span class="gitsheet__kind">
        {props.state.kind === "commit" ? t("git.commitDetail") : t("git.diff")}
      </span>
      <span class="gitsheet__title" title={title()}>
        {title()}
      </span>
      <span class="gitsheet__stat">
        <b>+{stats().add}</b>
        <i>−{stats().del}</i>
      </span>
      <button class="gitsheet__close" onClick={props.onClose} title={t("git.close")}>
        <IconX size={13} />
      </button>
    </header>
  );
}

/** 全宽差异面板：从侧栏点开后浮在整个工作区上，不再挤在 268px 里。 */
export function DiffSheet(props: {
  state: SheetState;
  onClose: () => void;
  onFile: (path: string) => void;
  onBack: () => void;
  onHunk?: (file: string, hunk: number, staged: boolean) => void;
}) {
  const partial = () => (props.state.kind === "diff" ? props.state.partial : undefined);
  const hunkAction = () => {
    const target = partial();
    const handler = props.onHunk;
    if (!target || !handler) return undefined;
    return (hunk: number) => handler(target.file, hunk, target.staged);
  };
  onMount(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      props.onClose();
    };
    window.addEventListener("keydown", onKey);
    onCleanup(() => window.removeEventListener("keydown", onKey));
  });

  return (
    <Dialog
      label={props.state.kind === "commit" ? props.state.detail.subject : props.state.title}
      size="wide"
      class="gitsheet__panel"
      onClose={props.onClose}
    >
      <SheetHead state={props.state} onClose={props.onClose} onBack={props.onBack} />
      <div class="gitsheet__body">
        <Show
          when={props.state.kind === "diff"}
          fallback={
            <CommitBody detail={(props.state as CommitSheetState).detail} onFile={props.onFile} />
          }
        >
          <DiffBody
            state={props.state as DiffSheetState}
            hunkAction={hunkAction()}
            hunkLabel={partial()?.staged ? t("git.unstageHunk") : t("git.stageHunk")}
          />
        </Show>
      </div>
    </Dialog>
  );
}
