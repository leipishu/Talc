import { useMode } from "../../app/modes/context";
import type { SplitSide } from "../../app/modes/types";
import { dragLabel } from "./tabDrag";

/** 松手后那一栏会落在哪：只画区域轮廓，不画正文。
 *  拖动过程中真正的排版一点不动——它只是盖在上面的一层示意，
 *  命中检测、窗格归属、边缘判定全都还按原来的布局算，
 *  所以拖回去的时候不会出现"逻辑上已经是分屏"的错乱。 */
export function DropRegion(props: { side: SplitSide }) {
  const ctx = useMode();
  return (
    <div
      class={`drop-region drop-region--${props.side}`}
      // 尺寸交给 CSS 夹紧，和 splitWith 之后真正拿到的宽/高一致
      style={{ "--drop-size": `${ctx.session.splitSize}px` } as Record<string, string>}
      aria-hidden="true"
    >
      <div class="drop-region__bar">
        <span class="drop-region__tab">{dragLabel()}</span>
      </div>
    </div>
  );
}
