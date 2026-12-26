import type { CommandHandler, IpcArgs } from "./types";
import { str, strArray, num } from "./types";
import { demoBriefs } from "../notes/index/demo";
import { BLOG_ROOT, baseName, joinPath } from "./paths";
import {
  createDirMark,
  listTrashBin,
  purgeTrashBin,
  putTrashItem,
  readVfsInRoot,
  renameVfs,
  restoreTrashBin,
  stampOf,
  trashVfs,
  treeVfs,
  writeVfs,
} from "./vfs";
import { DEMO_NOTE_FILES } from "./notesContent";
import type { PreparedBlock, PreparedDocument } from "../ipc";

function readAny(path: string): string | null {
  const direct = readVfsInRoot(BLOG_ROOT, path);
  if (direct !== null) return direct;
  const rel = path.replace(/^demo:\/\/?vault\//i, "");
  return DEMO_NOTE_FILES.find((f) => f.path === rel || path.endsWith(`/${f.path}`))?.text ?? null;
}

function extractBlocks(text: string): PreparedBlock[] {
  const blocks: PreparedBlock[] = [];
  for (const match of text.matchAll(/```mermaid\s*\n([\s\S]*?)```/g)) {
    blocks.push({ kind: "mermaid", code: (match[1] ?? "").trim(), display: true });
  }
  for (const match of text.matchAll(/\$\$\s*([\s\S]*?)\s*\$\$/g)) {
    blocks.push({ kind: "math", code: (match[1] ?? "").trim(), display: true });
  }
  return blocks.slice(0, 24);
}

function prepareDocument(args: IpcArgs): PreparedDocument {
  const path = str(args.path);
  const text = readAny(path) ?? "";
  const stamp = stampOf(path) ?? { mtime: 1700000000000, size: text.length };
  return {
    text,
    eol: "\n",
    encoding: "utf-8",
    stamp,
    images: [],
    canvas: [],
    blocks: extractBlocks(text),
  };
}

function readDocument(args: IpcArgs): string {
  const text = readAny(str(args.path));
  if (text === null) throw Object.assign(new Error("missing file"), { code: "file.not_found" });
  return text;
}

function writeDocument(args: IpcArgs) {
  const path = str(args.path);
  writeVfs(path, str(args.content));
  return stampOf(path) ?? { mtime: Date.now(), size: str(args.content).length };
}

function writeEncodedNote(args: IpcArgs): number | null {
  writeVfs(str(args.path), str(args.content));
  return null;
}

function readEncodedNote(args: IpcArgs) {
  return { text: readDocument(args), encoding: "utf-8" };
}

function createNote(args: IpcArgs): null {
  writeVfs(str(args.path), str(args.content));
  return null;
}

function renamePath(args: IpcArgs): null {
  renameVfs(str(args.from), str(args.to));
  return null;
}

function trashPath(args: IpcArgs): string {
  const root = str(args.root);
  const path = str(args.path);
  const removed = trashVfs(root, path);
  return putTrashItem(root, path, removed);
}

function listTrash(args: IpcArgs) {
  return listTrashBin(str(args.root));
}

function restoreTrash(args: IpcArgs): string {
  return restoreTrashBin(str(args.root), str(args.path));
}

function purgeTrash(args: IpcArgs): null {
  purgeTrashBin(str(args.root), str(args.path));
  return null;
}

function emptyTrash(args: IpcArgs): null {
  purgeTrashBin(str(args.root));
  return null;
}

function saveAttachment(args: IpcArgs): string {
  const root = str(args.root);
  const name = str(args.name);
  const data = str(args.data);
  const rel = `assets/${Date.now().toString(36)}-${name}`;
  writeVfs(joinPath(root, rel), data);
  return rel;
}

export const vfsHandlers: Record<string, CommandHandler> = {
  read_document: readDocument,
  read_document_encoded: (args) => ({ text: readDocument(args), encoding: "utf-8" }),
  write_document: writeDocument,
  forget_document: () => null,
  prepare_document: prepareDocument,
  file_stamp: (args) => stampOf(str(args.path)) ?? { mtime: 0, size: 0 },
  notes_stamps: () => [],
  notes_meta: () => demoBriefs(),
  notes_briefs: (args) => demoBriefs().filter((item) => strArray(args.paths).includes(item.path)),
  notes_save: writeEncodedNote,
  notes_read_encoded: readEncodedNote,
  list_tree: (args) => treeVfs(str(args.path), num(args.depth, 4)),
  create_note: createNote,
  create_dir: (args) => {
    createDirMark(str(args.path));
    return null;
  },
  rename_path: renamePath,
  reveal_path: () => null,
  trash_path: trashPath,
  list_trash: listTrash,
  restore_trash: restoreTrash,
  purge_trash: purgeTrash,
  empty_trash: emptyTrash,
  write_conflict: (args) => {
    const name = str(args.name);
    writeVfs(joinPath(str(args.root), `.talc/conflicts/${name}`), str(args.content));
    return `.talc/conflicts/${name}`;
  },
  save_attachment: saveAttachment,
  copy_attachment: (args) => joinPath(str(args.dir) || "assets", baseName(str(args.from))),
  notes_probe_obsidian: () => ({ found: false, plugins: [], themes: [], files: [] }),
  file_assoc_status: () => ({
    supported: false,
    registered: false,
    isDefault: false,
  }),
  take_open_files: () => [],
  app_ready: () => null,
  git_watch: () => true,
  git_ignore_talc: () => true,
};
