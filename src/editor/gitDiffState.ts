import { StateEffect, StateField } from "@codemirror/state";
import type { Text } from "@codemirror/state";
import { MAX_DIFF_LINES, diffMarks, emptyMarks, sameMarks } from "./gitDiffModel";
import type { GitMarks } from "./gitDiffModel";

/** 源码模式行标的两份状态：基线文本、折好的标记。
 *
 *  这一层是纯的——不碰 DOM、不读 i18n，单测可以直接跑。
 *  画法在 `gitDiff.ts`，取基线在 `gitBaseline.ts`。
 *
 *  基线来自 `git_file_baseline`（index 里那一份），取一次；之后每次文档变化
 *  都在这里按基线重算行标（纯计算、同步、微秒级）。把整份 diff 交给 git 去算
 *  的话，色条只能等保存之后、git 跑完才出现——那是秒级。 */

/** 基线文本按行拆好。`null` 表示「没有基线」，不画任何行标。 */
export const setGitBaseline = StateEffect.define<readonly string[] | null>();

/** 没有基线：不在仓库里、被 .gitignore 排除、二进制。
 *
 *  注意空数组不是「没有基线」——那是「基线是空文本」，未跟踪的新文件就是这种，
 *  整篇按新增画绿，和 Git 面板给未跟踪文件补的全新增补丁一致。 */
export const noBaseline: readonly string[] | null = null;

export const gitBaselineField = StateField.define<readonly string[] | null>({
  create: () => noBaseline,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setGitBaseline)) return effect.value;
    }
    return value;
  },
});

export const gitMarksField = StateField.define<GitMarks>({
  create: () => emptyMarks,
  update(value, tr) {
    // 只在文档或基线变了的时候重算；光标移动、滚动一律不碰
    if (!tr.docChanged && !tr.effects.some((effect) => effect.is(setGitBaseline))) {
      return value;
    }
    const baseline = tr.state.field(gitBaselineField);
    if (!baseline || tr.state.doc.lines > MAX_DIFF_LINES) return emptyMarks;
    const next = diffMarks(baseline, docLines(tr.state.doc));
    // 标记没变就留着旧对象：行号槽按身份判断要不要重画
    return sameMarks(value, next) ? value : next;
  },
});

function docLines(doc: Text): string[] {
  const out: string[] = [];
  for (const line of doc.iterLines()) out.push(line);
  return out;
}
