import type { MarkdownIt, StateBlock } from "markdown-it";
import type { FeatureFlags } from "../app/features";
import {
  CONTAINER_COLOR,
  containerOpen,
  containerPreviewStyle,
  DEFAULT_CONTAINER_LABELS,
  isContainerClose,
  type ContainerKind,
} from "../doc/containers";
import type { RenderLabels } from "../doc/callouts";
import { escapeHtml } from "./html";

interface ContainerEnv {
  flags?: FeatureFlags;
  labels?: RenderLabels;
}

function lineText(state: StateBlock, line: number): string {
  const start = state.bMarks[line] + state.tShift[line];
  return state.src.slice(start, state.eMarks[line]);
}

function fenceOf(line: string): { char: string; length: number } | null {
  const match = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
  if (!match) return null;
  return { char: match[1][0], length: match[1].length };
}

function closesFence(line: string, fence: { char: string; length: number }): boolean {
  const char = fence.char === "`" ? "`" : "~";
  return new RegExp(`^\\s{0,3}${char}{${fence.length},}\\s*$`).test(line);
}

/** 从开容器下一行起找配对的 `:::`，跳过围栏代码块与嵌套容器。 */
function findClose(state: StateBlock, from: number, endLine: number): number {
  let fence: { char: string; length: number } | null = null;
  let depth = 0;
  for (let line = from; line < endLine; line++) {
    const text = lineText(state, line);
    if (fence) {
      if (closesFence(text, fence)) fence = null;
      continue;
    }
    const opened = fenceOf(text);
    if (opened) {
      fence = opened;
      continue;
    }
    if (containerOpen(text)) {
      depth += 1;
      continue;
    }
    if (isContainerClose(text)) {
      if (depth === 0) return line;
      depth -= 1;
    }
  }
  return -1;
}

function containerRule(
  state: StateBlock,
  startLine: number,
  endLine: number,
  silent: boolean,
): boolean {
  if (state.sCount[startLine] - state.blkIndent >= 4) return false;
  const env = state.env as ContainerEnv | undefined;
  if (!env?.flags?.container) return false;
  const opened = containerOpen(lineText(state, startLine));
  if (!opened) return false;
  const close = findClose(state, startLine + 1, endLine);
  if (close < 0) return false;
  if (silent) return true;

  const open = state.push("container_open", "div", 1);
  open.meta = { kind: opened.kind, color: CONTAINER_COLOR[opened.kind] };
  const labels = env.labels ?? DEFAULT_CONTAINER_LABELS;
  open.content = opened.title ?? labels[opened.kind] ?? DEFAULT_CONTAINER_LABELS[opened.kind];
  const parent = state.parentType;
  state.parentType = "container";
  state.md.block.tokenize(state, startLine + 1, close);
  state.parentType = parent;
  state.push("container_close", "div", -1);
  state.line = close + 1;
  return true;
}

/** VitePress / VuePress 风格的 `::: tip` 容器。只在扩展开启时接管。 */
export function installContainers(instance: MarkdownIt): void {
  instance.block.ruler.before("fence", "talc_container", containerRule);
  instance.renderer.rules.container_open = (tokens, index) => {
    const token = tokens[index];
    const meta = token.meta as { kind?: ContainerKind; color?: string } | null;
    const kind = meta?.kind ?? "info";
    const color = meta?.color ?? "note";
    const title = escapeHtml(token.content);
    return (
      `<div class="callout callout--${color} is-container" style="${containerPreviewStyle(kind)}">` +
      `<div class="is-callout-title"><span>${title}</span></div>\n`
    );
  };
  instance.renderer.rules.container_close = () => "</div>\n";
}

/** 给测试与调用方一个稳定的类型出口。 */
export type { ContainerKind };
