import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import { previewOf, zonesOf } from "../../layout/dropZones";
import type { Box, DropZone } from "../../layout/dropZones";
import { t } from "../../i18n";
import { zoneOfTarget } from "./dropTarget";
import type { DropTarget } from "./dropTarget";

/** 只画四条边：中心是"什么都不指"的默认区，不需要额外一圈框。 */
const ZONES: DropZone[] = ["left", "right", "top", "bottom"];

function labelOf(target: DropTarget, zone: DropZone): string {
  if (target.kind === "blocked") {
    return target.reason === "max-leaves" ? t("drop.blockedMax") : t("drop.blockedSingle");
  }
  if (target.kind === "into") return t("drop.into");
  if (zone === "left") return t("drop.splitLeft");
  if (zone === "right") return t("drop.splitRight");
  if (zone === "top") return t("drop.splitUp");
  return t("drop.splitDown");
}

function place(box: Box): Record<string, string> {
  return {
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
  };
}

/** 拖拽落点覆盖层：把五个区直接画在窗格上，高亮块就是松手后的结果。
 *
 *  区域以前是隐形的（按百分比切四条边带），用户只能靠试。现在拖动一开始就
 *  把五块摆出来：哪块亮，松手就落在哪块。不可用的落点照样画，但置灰并写原因。
 *
 *  覆盖层挂在窗格内部（inset: 0），自己量尺寸，不读全局布局。 */
export function DropZones(props: { target: DropTarget }) {
  let host: HTMLDivElement | undefined;
  const [size, setSize] = createSignal({ w: 0, h: 0 });

  onMount(() => {
    const el = host;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setSize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    observer.observe(el);
    onCleanup(() => observer.disconnect());
  });

  const box = (): Box => ({ left: 0, top: 0, width: size().w, height: size().h });
  const zones = () => zonesOf(box());
  const active = () => zoneOfTarget(props.target);
  const result = () => previewOf(active() ?? "center", box());
  const blocked = () => props.target.kind === "blocked";

  return (
    <div class="dropzones" ref={host} aria-hidden="true">
      <Show when={size().w > 0}>
        <For each={ZONES}>
          {(zone) => (
            <div
              class="dropzones__zone"
              classList={{ "is-active": zone === active() }}
              style={place(zones()[zone])}
            />
          )}
        </For>

        <div
          class="dropzones__result"
          classList={{
            "is-blocked": blocked(),
            "is-into": props.target.kind === "into",
          }}
          style={place(result())}
        >
          <span class="dropzones__label">{labelOf(props.target, active() ?? "center")}</span>
        </div>
      </Show>
    </div>
  );
}
