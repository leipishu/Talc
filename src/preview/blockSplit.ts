/** 顶层块切分：把 markdown-it 的扁平 token 流按「一个顶层块一组」切成区间。
 *  纯函数，不依赖渲染器，便于单测。 */

export interface BlockToken {
  level: number;
  nesting: number;
  map: [number, number] | null;
}

export interface BlockSpan {
  /** 组在 tokens 里的起止下标（左闭右开） */
  start: number;
  end: number;
  /** 块起始行（0-based），已加上调用方给的偏移 */
  line: number;
}

/** 按顶层 token 切组：`level === 0 && nesting >= 0` 开启新块，
 *  其后的闭合 token（`nesting === -1`）与嵌套子 token 都归到同一块。
 *  没有 `map` 的块沿用上一块的起始行。 */
export function blockSpans(tokens: readonly BlockToken[], offset = 0): BlockSpan[] {
  const spans: BlockSpan[] = [];
  let start = 0;
  let line = offset;
  const flush = (end: number): void => {
    if (end <= start) return;
    const first = tokens[start];
    if (first?.map) line = first.map[0] + offset;
    spans.push({ start, end, line });
  };
  for (let i = 1; i < tokens.length; i++) {
    const token = tokens[i];
    if (token && token.level === 0 && token.nesting >= 0) {
      flush(i);
      start = i;
    }
  }
  flush(tokens.length);
  return spans;
}
