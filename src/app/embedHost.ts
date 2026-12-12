/** 笔记嵌入的宿主接口：编辑器与预览都只认这张契约，不认笔记模式。
 *
 *  为什么要这一层：`![[某篇笔记]]` 要读磁盘、解析链接、渲染 markdown，
 *  这些能力全在笔记模式里。编辑器（`src/editor`）是博客与笔记共用的，
 *  直接 import 笔记模块会把笔记的 store、IO、索引一起拖进博客的包里。
 *  所以这里只留一个注册表：笔记模式启动时把实现挂上来，编辑器按需取。
 *
 *  没有宿主（博客 / 简单模式）时，`![[某篇笔记]]` 保持纯文本，
 *  不会再被当成一张指向 `.md` 的破图。 */

/** 嵌套层数上限：宿主文档里的嵌入是 0 层，嵌进去的笔记里再嵌是 1 层。 */
export const EMBED_MAX_DEPTH = 3;

export interface NoteEmbedAsk {
  /** 宿主文档的路径（`![[x]]` 的相对基准）。空串表示不知道，按库根解析 */
  from: string;
  /** 原样的目标文本；空串表示"这一篇"（`![[#小节]]`） */
  target: string;
  heading: string | null;
  block: string | null;
  alias: string | null;
  /** 已经嵌了几层 */
  depth: number;
  /** 这条链上已经展开过的 `路径#小节` 键，用来断循环 */
  stack: string[];
}

/** 失败原因只给稳定的枚举，文案由调用方按 i18n 出：
 *  宿主这边不该知道界面用哪种语言。 */
export type NoteEmbedMiss = "host" | "missing" | "section" | "cycle" | "deep" | "unreadable";

export type NoteEmbedResult =
  | { ok: true; path: string; key: string; title: string; html: string }
  | { ok: false; reason: NoteEmbedMiss; title: string };

export interface NoteEmbedHost {
  /** 读一篇笔记（或它的一节 / 一块）并渲染成 HTML。
   *  返回的 HTML 里嵌套的 `![[…]]` 仍是占位元素，由调用方递归补渲染。 */
  load(ask: NoteEmbedAsk): Promise<NoteEmbedResult>;
  /** 打开嵌入指向的笔记；带小节时滚到那一节 */
  openRef(ask: { from: string; target: string; heading: string | null }): void;
  /** 嵌进来的正文里点了 `[[双链]]` */
  openWiki(from: string, target: string): void;
}

let host: NoteEmbedHost | null = null;

export function setNoteEmbedHost(next: NoteEmbedHost | null): void {
  host = next;
}

export function noteEmbedHost(): NoteEmbedHost | null {
  return host;
}
