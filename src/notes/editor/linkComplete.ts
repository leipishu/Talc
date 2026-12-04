import type { Completion, CompletionContext, CompletionResult } from "@codemirror/autocomplete";
import type { CompletionSource } from "@codemirror/autocomplete";
import { briefs } from "../index/state";
import * as api from "../index/api";
import { resolveTarget, stem } from "../index/lookup";
import { fuzzy } from "../palette/fuzzy";
import { workspace } from "../store/workspace";

/** 双链补全：标题、别名、路径、标题层级。
 *
 *  与博客那份"列文件名"分开：笔记里的 `[[` 要能写 `[[项目/设计]]`、
 *  `[[设计|别名]]`、`[[设计#小节]]`，只给文件名会让人一直补全到同名文件里去。
 *
 *  只读 `briefs()`（一次 IPC 取回的全库列表），不为每次键入再请求后端；
 *  `#` 之后的标题需要具体文件的内容，才走一次 `notes_headings`。 */

const PLAIN = /(!?)\[\[([^\]\n|]*)$/;
const HEADING = /(!?)\[\[([^\]\n#|]*)#([^\]\n|]*)$/;

/** 同名笔记不止一篇时写路径，否则写文件名——和 Obsidian 的默认一致。 */
function insertText(path: string): string {
  const name = stem(path);
  const same = briefs().filter((item) => stem(item.path).toLowerCase() === name.toLowerCase());
  if (same.length <= 1) return name;
  return path.replace(/\.(md|markdown|mdx)$/i, "");
}

function linkOptions(query: string, limit: number): Completion[] {
  const scored: { option: Completion; score: number }[] = [];

  for (const item of briefs()) {
    const text = insertText(item.path);
    let score = fuzzy(item.title, query)?.score ?? null;
    if (score === null) {
      for (const alias of item.aliases) {
        const hit = fuzzy(alias, query);
        if (hit && (score === null || hit.score > score)) score = hit.score;
      }
    }
    if (score === null) {
      const hit = fuzzy(item.path, query);
      if (hit) score = hit.score * 0.6;
    }
    if (score === null) continue;

    scored.push({
      option: {
        label: item.title,
        detail: item.path,
        apply: text,
        type: "text",
      },
      score,
    });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.option);
}

async function headingOptions(
  from: string,
  target: string,
  query: string,
  limit: number,
): Promise<Completion[]> {
  const root = workspace.vault;
  if (!root) return [];
  const path = target.trim() ? resolveTarget(from, target) : from;
  if (!path) return [];

  try {
    const headings = await api.headings(root, path);
    return headings
      .filter((heading) => !query || heading.text.toLowerCase().includes(query.toLowerCase()))
      .slice(0, limit)
      .map((heading) => ({
        label: heading.text,
        detail: `H${heading.level}`,
        apply: heading.text,
        type: "text",
      }));
  } catch {
    return [];
  }
}

export function notesWikiSource(path: () => string): CompletionSource {
  return async (context: CompletionContext): Promise<CompletionResult | null> => {
    const headingMatch = context.matchBefore(HEADING);
    if (headingMatch) {
      const parts = HEADING.exec(headingMatch.text);
      if (!parts) return null;
      const query = parts[3];
      const options = await headingOptions(path(), parts[2], query, 20);
      if (options.length === 0) return null;
      return { from: headingMatch.from + headingMatch.text.length - query.length, options };
    }

    const plainMatch = context.matchBefore(PLAIN);
    if (!plainMatch) return null;
    const parts = PLAIN.exec(plainMatch.text);
    if (!parts) return null;
    const query = parts[2].trim();
    const options = linkOptions(query, 24);
    if (options.length === 0) return null;
    return { from: plainMatch.from + plainMatch.text.length - parts[2].length, options };
  };
}
