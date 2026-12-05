import { isDesktop } from "../../ipc";
import type {
  GraphData,
  GraphFilter,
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
import { relativeOf } from "../fs";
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

/** 增量元数据：只问变更过的路径。索引事件里 `changed` 通常只有一两篇。 */
export async function briefsAt(root: string, paths: string[]): Promise<NoteBrief[]> {
  if (isDemoVault(root)) return demo.demoBriefs().filter((item) => paths.includes(item.path));
  return ipc.notesBriefs(root, paths);
}

export async function search(root: string, query: string, limit = 500): Promise<SearchResult> {
  if (isDemoVault(root)) return demo.demoSearch(query, limit);
  return ipc.notesSearch(root, query, limit);
}

/** 索引只认库内相对路径；调用方拿到的往往是标签里的绝对路径，统一在这里转。 */
function rel(root: string, path: string): string {
  return relativeOf(root, path);
}

export async function links(root: string, path: string): Promise<LinkInfo> {
  const target = rel(root, path);
  if (isDemoVault(root)) return demo.demoLinks(target);
  return ipc.notesLinks(root, target);
}

export async function headings(root: string, path: string): Promise<Heading[]> {
  const target = rel(root, path);
  if (isDemoVault(root)) return demo.demoHeadings(target);
  return ipc.notesHeadings(root, target);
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
  const source = rel(root, from);
  const target = rel(root, to);
  if (isDemoVault(root)) return demo.demoRenameNote(source, target, updateLinks);
  return ipc.notesRename(root, source, target, updateLinks, skip);
}

export async function resolve(root: string, from: string, target: string): Promise<string | null> {
  const source = rel(root, from);
  if (isDemoVault(root)) return demo.demoResolve(target);
  return ipc.notesResolve(root, source, target);
}

/** 图谱。`focus` 传的是库内相对路径，与索引同一口径。 */
export async function graph(root: string, filter: GraphFilter = {}): Promise<GraphData> {
  if (isDemoVault(root)) return demo.demoGraph(filter);
  return ipc.notesGraph(root, filter);
}
