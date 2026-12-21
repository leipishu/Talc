import { For, Show } from "solid-js";
import { refuseText } from "./coverActions";
import type { CoverPatchResult } from "../../../ipc";

/** 删除 / 重命名被嵌套字段挡住时的文章清单。 */
export function BlockedList(props: { blocked: CoverPatchResult[] }) {
  return (
    <Show when={props.blocked.length > 0}>
      <div
        style={{
          display: "flex",
          "flex-direction": "column",
          gap: "2px",
          "max-height": "96px",
          overflow: "auto",
        }}
      >
        <For each={props.blocked}>
          {(item) => (
            <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
              {item.article} — {refuseText(item.reason)}
            </span>
          )}
        </For>
      </div>
    </Show>
  );
}
