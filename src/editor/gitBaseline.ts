import { createEffect, on } from "solid-js";
import type { EditorView } from "@codemirror/view";
import type { ModeContextValue } from "../app/modes/context";
import { gitGen } from "../app/gitState";
import { fsRev, gitRev } from "../app/store";
import { paneTab, paneView, sessions } from "../app/modes/store";
import type { LeafId } from "../app/modes/types";
import { relativeTo } from "../app/paths";
import { gitFileBaseline } from "../ipc";
import { noBaseline, setGitBaseline } from "./gitDiffState";
import type { EditorSession } from "./kit/session";

/** 源码模式行标的基线：index 里那一份文本，取一次就够。
 *
 *  行标本身由编辑器按这份基线实时算（见 `gitDiff.ts`），所以这里只需要在
 *  「换文件、磁盘变化、Git 操作」时把基线换掉。取一次整份 diff 交给 git 去算的话，
 *  色条只能等保存之后、git 跑完才出现——那是秒级，用户要的是毫秒级。 */

/** 基线缓存：切标签、切模式、重开同一篇都命中同一份，不用再问一次 IPC。
 *  文件变化、暂存 / 提交 / 撤销 / 外部 Git 操作都会让 index 变，
 *  任何一路变化都要整代作废，否则工作区干净了色条还挂在旧基线上。 */
let cacheRev = "";
const baselines = new Map<string, readonly string[] | null>();

function cacheKey(root: string, relative: string): string {
  return `${root}\u0000${relative}`;
}

function cachedBaseline(
  rev: string,
  root: string,
  relative: string,
): readonly string[] | null | undefined {
  if (rev !== cacheRev) {
    cacheRev = rev;
    baselines.clear();
  }
  return baselines.get(cacheKey(root, relative));
}

/** 基线按行拆。`\r\n` 与单独的 `\r` 都算换行，和 CodeMirror 的行模型对齐，
 *  否则 CRLF 文件会被整篇标成改过。空文本是零行，不是一行空行——
 *  未跟踪文件靠这一点把整篇标成新增。 */
function splitLines(text: string): readonly string[] {
  return text === "" ? [] : text.split(/\r\n?|\n/);
}

/** 取一份文件的基线，顺手进缓存。`null` = 不画（不在仓库 / 被忽略 / 二进制）。 */
async function loadBaseline(
  rev: string,
  root: string,
  relative: string,
): Promise<readonly string[] | null> {
  try {
    const text = await gitFileBaseline(root, relative);
    const lines = text === null ? noBaseline : splitLines(text);
    // 取的过程中磁盘又变了：这一代已经作废，别写回去
    if (rev === cacheRev) baselines.set(cacheKey(root, relative), lines);
    return lines;
  } catch {
    return noBaseline;
  }
}

/** 接线：基线变了就写回编辑器状态，行标随文档变化自动重算。
 *
 *  基线只在这几种情况下重取：换标签、磁盘变化（保存 / 暂存 / 外部改动）、
 *  文件在外部被改过（`stale` 时先不画，免得拿旧正文对旧基线）。
 *  只在源码视图取：另外两种视图没有行号槽，取来也没人看，还会让每次按键
 *  白跑一遍比对。切回源码时缓存命中，行标是当场出现的。
 *
 *  返回值用来在状态被整体重建之后（补读正文、外部重载）把基线补回去。 */
export function useGitDiff(
  ctx: ModeContextValue,
  pane: () => LeafId,
  session: () => EditorSession | undefined,
): () => void {
  let seq = 0;
  let applied: readonly string[] | null = noBaseline;

  const apply = (view: EditorView, lines: readonly string[] | null) => {
    applied = lines;
    view.dispatch({ effects: setGitBaseline.of(lines) });
  };

  createEffect(
    on(
      () => {
        const tabId = paneTab(ctx.id, pane());
        const tab = sessions[ctx.id].tabs.find((item) => item.id === tabId);
        return {
          rev: `${fsRev()}:${gitRev()}:${gitGen()}`,
          path: tab?.path ?? "",
          stale: tab?.stale ?? false,
          mode: paneView(ctx.id, pane()),
          root: ctx.session.root,
        };
      },
      (deps) => {
        const view = session()?.current;
        if (!view) return;

        const ticket = ++seq;
        const { rev, path, stale, mode, root } = deps;
        if (!root || !path || stale || mode !== "source") {
          apply(view, noBaseline);
          return;
        }

        const relative = relativeTo(root, path);
        const hit = cachedBaseline(rev, root, relative);
        if (hit !== undefined) {
          apply(view, hit);
          return;
        }
        void loadBaseline(rev, root, relative).then((lines) => {
          if (ticket !== seq || !view.dom.isConnected) return;
          apply(view, lines);
        });
      },
      { defer: true },
    ),
  );

  // 状态重建之后字段是空的：把最后那一次基线原样补回去，不用再问 IPC
  return () => {
    const view = session()?.current;
    if (view) view.dispatch({ effects: setGitBaseline.of(applied) });
  };
}
