import type { MarkdownIt, StateBlock, StateCore, StateInline } from "markdown-it";
import { escapeHtml } from "./html";

/** 脚注：`[^1]` 引用 + `[^1]: 正文` 定义。
 *
 *  markdown-it 没有内置脚注。这里补最小可用的一套：
 *    - 定义行收进 `env.footnotes`，正文里不出现；
 *    - 引用按出现顺序编号，渲染成上标链接；
 *    - 文末统一输出一节 `.footnotes`，按编号列出定义正文。
 *  与导出口径一致：编号按"引用出现的顺序"，不是定义顺序。 */

interface Env {
  footnotes?: {
    order: string[];
    defs: Map<string, string>;
    counts: Map<string, number>;
  };
}

function envOf(state: { env: unknown }): NonNullable<Env["footnotes"]> {
  const env = state.env as Env;
  env.footnotes ??= { order: [], defs: new Map(), counts: new Map() };
  return env.footnotes;
}

const DEF = /^\[\^([^\]\s]+)\]:[ \t]*(.*)$/;
const REF = /^\[\^([^\]\s]+)\]/;

/** 定义行：`[^1]: 正文`，缩进两格的续行属于同一条。 */
function definitionRule(
  state: StateBlock,
  startLine: number,
  endLine: number,
  silent: boolean,
): boolean {
  const start = state.bMarks[startLine] + state.tShift[startLine];
  const text = state.src.slice(start, state.eMarks[startLine]);
  const match = DEF.exec(text);
  if (!match) return false;
  if (silent) return true;

  const label = match[1];
  let body = match[2];
  let next = startLine + 1;
  while (next < endLine) {
    const line = state.src.slice(state.bMarks[next], state.eMarks[next]);
    if (!/^\s{2,}\S/.test(line)) break;
    body += `\n${line.trim()}`;
    next++;
  }

  envOf(state).defs.set(label, body);
  state.line = next;
  return true;
}

/** 引用：`[^1]`，按首次出现顺序编号。 */
function referenceRule(state: StateInline, silent: boolean): boolean {
  if (state.src.charCodeAt(state.pos) !== 0x5b) return false;
  const match = REF.exec(state.src.slice(state.pos, state.posMax));
  if (!match) return false;
  // silent 也要推进游标：markdown-it 用它探测链接标签，原地不动会直接抛错
  if (silent) {
    state.pos += match[0].length;
    return true;
  }

  const label = match[1];
  const footnotes = envOf(state);
  let index = footnotes.order.indexOf(label);
  if (index < 0) {
    footnotes.order.push(label);
    index = footnotes.order.length - 1;
  }
  const seq = (footnotes.counts.get(label) ?? 0) + 1;
  footnotes.counts.set(label, seq);

  const token = state.push("talc_footnote_ref", "", 0);
  token.meta = { label, index, seq };
  state.pos += match[0].length;
  return true;
}

/** 文末汇总。所有行内 token 都解析完之后再跑，编号才是"出现顺序"。 */
function sectionRule(state: StateCore): void {
  const footnotes = (state.env as Env).footnotes;
  if (!footnotes || footnotes.order.length === 0) return;

  const items = footnotes.order.map((label, index) => {
    const body = footnotes.defs.get(label) ?? "";
    const html = body ? state.md.renderInline(body) : "";
    const number = index + 1;
    return (
      `<li id="fn-${number}">` +
      `<a class="cm-fn cm-sup" href="#fnref-${number}">${number}</a> ${html}</li>`
    );
  });

  const token = new state.Token("talc_footnotes", "", 0);
  token.block = true;
  token.content = `<section class="footnotes"><ol>${items.join("")}</ol></section>`;
  state.tokens.push(token);
}

export function installFootnotes(md: MarkdownIt): void {
  md.block.ruler.before("reference", "talc_footnote_def", definitionRule, {
    alt: ["paragraph", "reference", "blockquote", "list"],
  });

  md.inline.ruler.before("link", "talc_footnote_ref", referenceRule);

  md.renderer.rules.talc_footnote_ref = (tokens, idx) => {
    const meta = tokens[idx].meta as { label: string; index: number; seq: number };
    const number = meta.index + 1;
    const id = meta.seq === 1 ? `fnref-${number}` : `fnref-${number}-${meta.seq}`;
    return (
      `<sup class="fn-ref"><a href="#fn-${number}" id="${id}"` +
      ` title="${escapeHtml(meta.label)}">${number}</a></sup>`
    );
  };

  md.core.ruler.push("talc_footnotes", sectionRule);
  md.renderer.rules.talc_footnotes = (tokens, idx) => `${tokens[idx].content}\n`;
}
