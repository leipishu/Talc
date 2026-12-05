import { createSignal } from "solid-js";
import type { DefaultView } from "../../app/settings";
import { workspace } from "./workspace";

/** 笔记库的本地配置。
 *
 *  按库根分开存：日记目录、模板文件这类东西属于"这个库怎么组织"，
 *  不是"这个应用长什么样"。换库之后应当跟着换，而不是把 A 库的
 *  日记目录带到 B 库去。
 *
 *  存在 localStorage 而不是库内的 `.talc/` 里，是因为这些值只影响本机
 *  的入口行为，写进库反而会让同一份笔记在别人机器上长出新目录。 */

export type NewNoteLocation = "root" | "current" | "folder";

export interface NotesConfig {
  version: 2;
  /** 日记目录，相对库根；空串表示放库根 */
  dailyDir: string;
  /** 日记文件名格式，见 `daily/template.ts` 的 `formatDate` */
  dailyFormat: string;
  /** 日记模板文件，相对库根；空串表示只用默认标题 */
  dailyTemplate: string;
  /** 模板目录，相对库根。目录里的每个 .md 都是"新建笔记"里可选的模板 */
  templateDir: string;
  /** 新建笔记默认落在哪 */
  newNoteLocation: NewNoteLocation;
  /** `newNoteLocation === "folder"` 时的目标目录 */
  newNoteDir: string;
  /** 随机笔记要跳过的目录前缀 */
  archiveDirs: string[];
  /** 附件目录，相对库根；默认 assets，兼容已有库 */
  attachmentDir: string;
  /** 新标签默认视图 */
  notesView: DefaultView;
  /** 是否显示底部状态栏 */
  statusBar: boolean;
  /** 打开全局图谱时默认显示孤立节点 */
  graphOrphans: boolean;
  /** 打开全局图谱时默认显示未解析链接 */
  graphUnresolved: boolean;
  /** 笔记自动保存间隔 */
  autosaveDelayMs: 500 | 1200 | 2000;
}

export const DEFAULT_CONFIG: NotesConfig = {
  version: 2,
  dailyDir: "日记",
  dailyFormat: "YYYY-MM-DD",
  dailyTemplate: "",
  templateDir: "模板",
  newNoteLocation: "root",
  newNoteDir: "",
  archiveDirs: ["归档"],
  attachmentDir: "assets",
  notesView: "wysiwyg",
  statusBar: true,
  graphOrphans: true,
  graphUnresolved: false,
  autosaveDelayMs: 1200,
};

const KEY = "talc.notes.config.v2";
const LEGACY_KEY = "talc.notes.config.v1";

type ConfigMap = Record<string, NotesConfig>;

function text(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

const VIEWS: DefaultView[] = ["wysiwyg", "hybrid", "source"];
const DELAYS: (500 | 1200 | 2000)[] = [500, 1200, 2000];

export function sanitize(raw: unknown): NotesConfig {
  const item = (raw ?? {}) as Partial<NotesConfig>;
  const location: NewNoteLocation =
    item.newNoteLocation === "current" || item.newNoteLocation === "folder"
      ? item.newNoteLocation
      : "root";
  const view = VIEWS.includes(item.notesView as DefaultView)
    ? (item.notesView as DefaultView)
    : DEFAULT_CONFIG.notesView;
  const delay = DELAYS.includes(item.autosaveDelayMs as 500 | 1200 | 2000)
    ? (item.autosaveDelayMs as 500 | 1200 | 2000)
    : DEFAULT_CONFIG.autosaveDelayMs;
  return {
    version: 2,
    dailyDir: text(item.dailyDir, DEFAULT_CONFIG.dailyDir),
    dailyFormat: text(item.dailyFormat, DEFAULT_CONFIG.dailyFormat),
    dailyTemplate: text(item.dailyTemplate, DEFAULT_CONFIG.dailyTemplate),
    templateDir: text(item.templateDir, DEFAULT_CONFIG.templateDir),
    newNoteLocation: location,
    newNoteDir: text(item.newNoteDir, DEFAULT_CONFIG.newNoteDir),
    archiveDirs: Array.isArray(item.archiveDirs)
      ? item.archiveDirs.filter((value): value is string => typeof value === "string")
      : [...DEFAULT_CONFIG.archiveDirs],
    attachmentDir: text(item.attachmentDir, DEFAULT_CONFIG.attachmentDir),
    notesView: view,
    statusBar: bool(item.statusBar, DEFAULT_CONFIG.statusBar),
    graphOrphans: bool(item.graphOrphans, DEFAULT_CONFIG.graphOrphans),
    graphUnresolved: bool(item.graphUnresolved, DEFAULT_CONFIG.graphUnresolved),
    autosaveDelayMs: delay,
  };
}

function readMap(key: string): Record<string, unknown> {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "{}") as Record<string, unknown>;
  } catch {
    return {};
  }
}

function read(): ConfigMap {
  const current = readMap(KEY);
  const legacy = readMap(LEGACY_KEY);
  const out: ConfigMap = {};
  for (const [root, value] of Object.entries(legacy)) out[root] = sanitize(value);
  for (const [root, value] of Object.entries(current)) out[root] = sanitize(value);
  if (Object.keys(legacy).length > 0) persist(out);
  return out;
}

function persist(map: ConfigMap): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    // 配额不足时放弃持久化：本次会话内的改动仍然生效
  }
}

const [configs, setConfigs] = createSignal<ConfigMap>(read());

/** 当前库的配置。没有库（启动台、浏览器空态）时给默认值，
 *  调用方不必先判断"有没有库"再决定读哪一份。 */
export function notesConfig(): NotesConfig {
  const root = workspace.vault;
  if (!root) return DEFAULT_CONFIG;
  return configs()[root] ?? DEFAULT_CONFIG;
}

export function updateNotesConfig(patch: Partial<NotesConfig>): void {
  const root = workspace.vault;
  if (!root) return;
  const next = sanitize({ ...notesConfig(), ...patch });
  const map = { ...configs(), [root]: next };
  setConfigs(map);
  persist(map);
}
