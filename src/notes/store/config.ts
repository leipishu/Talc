import { createSignal } from "solid-js";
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
}

export const DEFAULT_CONFIG: NotesConfig = {
  dailyDir: "日记",
  dailyFormat: "YYYY-MM-DD",
  dailyTemplate: "",
  templateDir: "模板",
  newNoteLocation: "root",
  newNoteDir: "",
  archiveDirs: ["归档"],
};

const KEY = "talc.notes.config.v1";

type ConfigMap = Record<string, NotesConfig>;

function text(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function sanitize(raw: unknown): NotesConfig {
  const item = (raw ?? {}) as Partial<NotesConfig>;
  const location: NewNoteLocation =
    item.newNoteLocation === "current" || item.newNoteLocation === "folder"
      ? item.newNoteLocation
      : "root";
  return {
    dailyDir: text(item.dailyDir, DEFAULT_CONFIG.dailyDir),
    dailyFormat: text(item.dailyFormat, DEFAULT_CONFIG.dailyFormat),
    dailyTemplate: text(item.dailyTemplate, DEFAULT_CONFIG.dailyTemplate),
    templateDir: text(item.templateDir, DEFAULT_CONFIG.templateDir),
    newNoteLocation: location,
    newNoteDir: text(item.newNoteDir, DEFAULT_CONFIG.newNoteDir),
    archiveDirs: Array.isArray(item.archiveDirs)
      ? item.archiveDirs.filter((value): value is string => typeof value === "string")
      : [...DEFAULT_CONFIG.archiveDirs],
  };
}

function read(): ConfigMap {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
    const out: ConfigMap = {};
    for (const [root, value] of Object.entries(raw)) out[root] = sanitize(value);
    return out;
  } catch {
    return {};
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
  const next = { ...notesConfig(), ...patch };
  const map = { ...configs(), [root]: next };
  setConfigs(map);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    // 配额不足时放弃持久化：本次会话内的改动仍然生效
  }
}
