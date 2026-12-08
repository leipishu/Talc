import { onCleanup, onMount } from "solid-js";
import { mountTooltip } from "./tooltip";

/** 自绘 tooltip 层：接管全站 title，外观与界面一致。
 *
 *  这里只负责挂载与卸载，事件编排与落点规则在 `./tooltip` / `./tooltipPlace`。 */
export function TooltipLayer() {
  onMount(() => {
    const handle = mountTooltip();
    onCleanup(() => handle.destroy());
  });

  return null;
}
