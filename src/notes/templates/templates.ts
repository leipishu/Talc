import { t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import * as api from "../index/api";
import { baseName, createNoteFile, readNote } from "../fs";
import { notesConfig } from "../store/config";

/** 模板：目录里的 .md 文件就是模板，没有第二种存储。
 *
 *  好处是"预设"与"自定义"是同一套东西——用户能在文件树里直接改模板，
 *  也能把任何一篇笔记拖进模板目录变成模板；坏处是模板目录必须可配置，
 *  否则会在别人的库里硬塞一个 `模板/`。 */

export interface TemplateRef {
  /** 库内相对路径 */
  path: string;
  title: string;
}

function stemOf(path: string): string {
  return baseName(path).replace(/\.(md|markdown|mdx)$/i, "");
}

export function templateDir(): string {
  return notesConfig()
    .templateDir.trim()
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "");
}

/** 模板目录下的所有笔记。借索引的轻量列表，不为这一件事再扫一遍盘。 */
export async function listTemplates(root: string): Promise<TemplateRef[]> {
  const dir = templateDir();
  if (!dir) return [];
  try {
    const briefs = await api.loadBriefs(root);
    return (
      briefs
        .filter((brief) => brief.path.startsWith(`${dir}/`))
        // 用文件名而不是 H1：模板正文里常常写的是 `# {{title}}`，
        // 拿 H1 当名字，列表里会出现一排 "{{title}}"
        .map((brief) => ({ path: brief.path, title: stemOf(brief.path) }))
        .sort((a, b) => a.title.localeCompare(b.title, "zh"))
    );
  } catch {
    // 索引还没建好时不给模板列表，但不该挡住"空白笔记"
    return [];
  }
}

export async function readTemplate(root: string, path: string): Promise<string> {
  try {
    return await readNote(root, path);
  } catch {
    return "";
  }
}

/** 新建模板文件，返回库内相对路径。同名不覆盖：加序号。 */
export async function createTemplate(root: string, name: string, body: string): Promise<string> {
  const dir = templateDir();
  const safe = name.trim().replace(/[\\/]/g, "-") || t("notes.template.untitled");
  for (let attempt = 1; attempt < 50; attempt++) {
    const stem = attempt === 1 ? safe : `${safe} ${attempt}`;
    const path = dir ? `${dir}/${stem}.md` : `${stem}.md`;
    try {
      await createNoteFile(root, path, body);
      return path;
    } catch (error) {
      if (typeof error === "object" && error && "code" in error && error.code !== "file.exists") {
        throw error;
      }
    }
  }
  throw new Error("template name exhausted");
}

/** 内置预设：不落盘，选中时直接当正文用。用户想留住就"存为模板"。 */
export interface Preset {
  id: string;
  nameKey: MessageKey;
  bodyKey: MessageKey;
}

export const PRESETS: Preset[] = [
  { id: "blank", nameKey: "notes.preset.blank", bodyKey: "notes.preset.blankBody" },
  { id: "meeting", nameKey: "notes.preset.meeting", bodyKey: "notes.preset.meetingBody" },
  { id: "reading", nameKey: "notes.preset.reading", bodyKey: "notes.preset.readingBody" },
  { id: "weekly", nameKey: "notes.preset.weekly", bodyKey: "notes.preset.weeklyBody" },
];

export function presetBody(preset: Preset): string {
  return t(preset.bodyKey);
}
