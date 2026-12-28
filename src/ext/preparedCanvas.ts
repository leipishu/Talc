/** 打开文档时 Rust 预渲染好的 canvas SVG：`code → svg`。首露直接插缓存，
 *  不再在主线程跑 `parseScene` + `sceneSvg`——这是滚动第一次露出时卡几毫秒的根因。
 *
 *  单独成模块：`document.ts` 只需要写入缓存，不该为了这个把 hydrate / sceneSvg
 *  整条渲染链带进笔记首屏的静态闭包。 */
const preparedCanvas = new Map<string, string>();

export function setPreparedCanvas(blocks: readonly { code: string; svg: string }[]): void {
  // 和图片一样按内容累积：分屏两篇文档各有 canvas，清理会让先打开的那篇首露再卡。
  for (const block of blocks) preparedCanvas.set(block.code, block.svg);
  while (preparedCanvas.size > 64) {
    const oldest = preparedCanvas.keys().next().value;
    if (oldest === undefined) break;
    preparedCanvas.delete(oldest);
  }
}

export function preparedCanvasSvg(code: string): string | undefined {
  return preparedCanvas.get(code);
}
