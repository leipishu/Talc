import { createSignal } from "solid-js";

/** 书签与"最近打开"。
 *
 *  两样都只活在前端：它们是"这一台机器上这个人的习惯"，不是库的一部分，
 *  写进 `.talc/` 反而会在同步库时把别人的习惯带过来。 */

export interface Bookmark {
  path: string;
  title: string;
  /** 标题级书签记录行号；文件级为 null */
  line: number | null;
  at: number;
}

const BOOKMARKS_KEY = "talc.notes.bookmarks.v1";
const RECENT_KEY = "talc.notes.recent.v1";
const RECENT_LIMIT = 50;

function readBookmarks(): Bookmark[] {
  try {
    const raw = window.localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Bookmark[];
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item?.path === "string") : [];
  } catch {
    return [];
  }
}

function readRecent(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as string[];
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export const [bookmarks, setBookmarks] = createSignal<Bookmark[]>(readBookmarks());
export const [recent, setRecent] = createSignal<string[]>(readRecent());

function persistBookmarks(next: Bookmark[]): void {
  setBookmarks(next);
  try {
    window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
  } catch {
    // 配额不足就只保留内存态
  }
}

function persistRecent(next: string[]): void {
  setRecent(next);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // 同上
  }
}

function same(path: string, line: number | null): (item: Bookmark) => boolean {
  return (item) => item.path === path && (item.line ?? null) === line;
}

export function isBookmarked(path: string | null, line: number | null = null): boolean {
  if (!path) return false;
  return bookmarks().some(same(path, line));
}

/** 同一个位置再点一次就是取消。 */
export function toggleBookmark(entry: { path: string; title: string; line?: number | null }): void {
  const line = entry.line ?? null;
  const existing = bookmarks().find(same(entry.path, line));
  if (existing) {
    persistBookmarks(bookmarks().filter((item) => item !== existing));
    return;
  }
  persistBookmarks([
    { path: entry.path, title: entry.title, line, at: Date.now() },
    ...bookmarks(),
  ]);
}

export function removeBookmark(path: string, line: number | null = null): void {
  persistBookmarks(bookmarks().filter((item) => !same(path, line)(item)));
}

export function clearBookmarks(): void {
  persistBookmarks([]);
}

/** 打开过的文件排到最前；重复打开只保留一条。 */
export function pushRecent(path: string): void {
  const next = [path, ...recent().filter((item) => item !== path)].slice(0, RECENT_LIMIT);
  persistRecent(next);
}

export function clearRecent(): void {
  persistRecent([]);
}
