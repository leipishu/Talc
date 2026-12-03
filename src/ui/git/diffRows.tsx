import { For, Show } from "solid-js";
import type { Seg, SplitRow, UnifiedRow } from "./diffModel";

/** 一行里的若干片段：改动部分带底色。 */
export function Segments(props: { segs?: Seg[]; text?: string }) {
  return (
    <Show when={props.segs} fallback={<>{props.text || "\u200b"}</>}>
      {(segs) => (
        <For each={segs()}>
          {(seg) => <span classList={{ dvr__mark: seg.mark }}>{seg.text || "\u200b"}</span>}
        </For>
      )}
    </Show>
  );
}

export function UnifiedLine(props: { row: UnifiedRow }) {
  const kind = () => props.row.kind ?? "ctx";
  return (
    <div class={`dvr dvr--${kind()}`}>
      <span class="dvr__no">{props.row.old ?? ""}</span>
      <span class="dvr__no">{props.row.new ?? ""}</span>
      <span class="dvr__sign">{kind() === "add" ? "+" : kind() === "del" ? "−" : ""}</span>
      <span class="dvr__text">
        <Segments segs={props.row.segs} text={props.row.text} />
      </span>
    </div>
  );
}

export function SplitHalf(props: { cell?: SplitRow["left"]; side: "left" | "right" }) {
  return (
    <div class={`dvs__half dvs__half--${props.side} ${props.cell ? `is-${props.cell.kind}` : ""}`}>
      <span class="dvr__no">{props.cell?.no ?? ""}</span>
      <span class="dvr__sign">
        {props.cell?.kind === "add" ? "+" : props.cell?.kind === "del" ? "−" : ""}
      </span>
      <span class="dvr__text">
        <Segments segs={props.cell?.segs} text={props.cell?.text} />
      </span>
    </div>
  );
}

/** `modified` 这类长名字在窄栏里放不下，一律缩成一个字母。 */
export function statusLabel(status: string): string {
  switch (status) {
    case "added":
      return "A";
    case "deleted":
      return "D";
    case "renamed":
      return "R";
    case "copied":
      return "C";
    default:
      return "M";
  }
}
