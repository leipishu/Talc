export interface Placement {
  left: number;
  top: number;
  width: number;
}

export const CARD_WIDTH = 336;

const GAP = 12;
const MARGIN = 12;

/** 卡片贴着高亮区放：下面放得下就放下方，否则上方，都放不下就夹在视口里。
 *  高亮区本身就占了大半屏（编辑区）时，卡片收进它的下沿——压到状态栏上会像多出来的浮层。
 *  左右方向以目标中线对齐，再夹进视口留出边距。 */
export function placeFor(box: DOMRect | null, height: number, vw: number, vh: number): Placement {
  const width = Math.min(CARD_WIDTH, vw - MARGIN * 2);
  if (!box) {
    return { left: (vw - width) / 2, top: Math.max(MARGIN, (vh - height) / 2), width };
  }

  let top: number;
  if (box.height >= vh * 0.55) {
    top = Math.max(MARGIN, box.bottom - height - MARGIN * 2);
  } else if (vh - box.bottom >= height + GAP) {
    top = box.bottom + GAP;
  } else if (box.top >= height + GAP) {
    top = box.top - GAP - height;
  } else {
    top = Math.min(Math.max(MARGIN, box.bottom + GAP), vh - height - MARGIN);
  }

  const centered = box.left + box.width / 2 - width / 2;
  const left = Math.min(Math.max(MARGIN, centered), vw - width - MARGIN);
  return { left, top, width };
}
