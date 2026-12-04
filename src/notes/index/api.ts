import { isDesktop } from "../../ipc";
import type {
  Heading,
  IndexStatus,
  LinkInfo,
  NoteBrief,
  RenameReport,
  ReplaceReport,
  SearchResult,
  TagNode,
} from "../../ipc/notes";
import * as ipc from "../../ipc/notes";
import { isDemoVault } from "../demo";
import * as demo from "./demo";

/** 索引查询的门面。
 *
 *  桌面端走 `talc-index`；浏览器预览用示例库现算（`index/demo.ts`）。
 *  上层（面板、面板的搜索框）只认这里，不为"有没有后端"分叉。 */

const DEMO_STATUS: IndexStatus = {
  state: "ready",
  rev: 1,
  notes: 0,
  links: 0,
  root: null,
  builtAt: 0,
};

export async function openIndex(root: string): Promise<IndexStatus> {
  if (isDemoVault(root)) return { ...DEMO_STATUS, notes: demo.demoBriefs().length };
  return ipc.notesIndexOpen(root);
}

export async function rebuildIndex(root: string): Promise<IndexStatus> {
  if (isDemoVault(root)) return { ...DEMO_STATUS, notes: demo.demoBriefs().length };
  return ipc.notesIndexRebuild(root);
}

export async function closeIndex(): Promise<void> {
  if (!isDesktop) return;
  await ipc.notesIndexClose();
}

export async function loadBriefs(root: string): Promise<NoteBrief[]> {
  if (isDemoVault(root)) return demo.demoBriefs();
  return ipc.notesMeta(root);
}

export async function search(root: string, query: string, limit = 500): Promise<SearchResult> {
  if (isDemoVault(root)) return demo.demoSearch(query, limit);
  return ipc.notesSearch(root, query, limit);
}

export async function links(root: string, path: string): Promise<LinkInfo> {
  if (isDemoVault(root)) return demo.demoLinks(path);
  return ipc.notesLinks(root, path);
}

export async function headings(root: string, path: string): Promise<Heading[]> {
  if (isDemoVault(root)) return demo.demoHeadings(path);
  return ipc.notesHeadings(root, path);
}

export async function tags(root: string): Promise<TagNode[]> {
  if (isDemoVault(root)) return demo.demoTags();
  return ipc.notesTags(root);
}

export async function replace(
  root: string,
  query: string,
  replacement: string,
  skip: string[],
): Promise<ReplaceReport> {
  if (isDemoVault(root)) return demo.demoReplace(query, replacement, skip);
  return ipc.notesReplace(root, query, replacement, skip);
}

export async function rename(
  root: string,
  from: string,
  to: string,
  updateLinks: boolean,
  skip: string[],
): Promise<RenameReport> {
  if (isDemoVault(root)) return demo.demoRenameNote(from, to, updateLinks);
  return ipc.notesRename(root, from, to, updateLinks, skip);
}

export async function resolve(root: string, from: string, target: string): Promise<string | null> {
  if (isDemoVault(root)) return demo.demoResolve(target);
  return ipc.notesResolve(root, from, target);
}
