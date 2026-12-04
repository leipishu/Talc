import type { Heading, NoteBrief } from "../../../ipc/notes";
import { demoFiles } from "../../demo";

/** 示例库的解析层：把内存里的 Markdown 拆成索引需要的东西。
 *
 *  只在 `pnpm dev` 且没有桌面壳时启用。规则与 `talc-index` 保持一致——
 *  围栏代码块与行内代码里的 `[[链接]]`、`#标签` 不算数，否则浏览器里
 *  看到的行为会骗人。 */

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const HEADING = /^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/;

export interface Parsed {
  title: string;
  aliases: string[];
  tags: string[];
  headings: Heading[];
  lines: string[];
}

export function stripFront(text: string): {
  body: string;
  offset: number;
  aliases: string[];
  tags: string[];
} {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!match) return { body: text, offset: 0, aliases: [], tags: [] };

  const aliases: string[] = [];
  const tags: string[] = [];
  for (const line of match[1].split(/\r?\n/)) {
    const at = line.indexOf(":");
    if (at < 0) continue;
    const key = line.slice(0, at).trim().toLowerCase();
    const value = line
      .slice(at + 1)
      .trim()
      .replace(/^\[|\]$/g, "");
    const items = value
      .split(",")
      .map((item) => item.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean);
    if (key === "aliases" || key === "alias") aliases.push(...items);
    if (key === "tags") tags.push(...items.map((item) => item.replace(/^#/, "")));
  }
  return {
    body: text.slice(match[0].length),
    offset: match[0].split("\n").length - 1,
    aliases,
    tags,
  };
}

function tagsInLine(line: string, into: string[]): void {
  // 行内代码与双链里的 #（`[[笔记#小节]]` 的锚点）都不算标签
  const plain = line.replace(/`[^`]*`/g, "").replace(/!?\[\[[^\]]*\]\]/g, "");
  for (const match of plain.matchAll(
    /(?:^|[\s，。：；、！？（）【】《》「」"'|([{>+,;:=-])#([\p{L}\p{N}_/-]+)/gu,
  )) {
    const tag = match[1].replace(/[/-]+$/, "");
    if (tag && !/^\d+$/.test(tag) && !into.includes(tag)) into.push(tag);
  }
}

export function parse(path: string, text: string): Parsed {
  const front = stripFront(text);
  const headings: Heading[] = [];
  const tags = [...front.tags];
  let title = "";
  let fence: string | null = null;

  const lines = front.body.split(/\r?\n/);
  lines.forEach((line, index) => {
    const marker = FENCE.exec(line);
    if (marker) {
      const token = marker[1][0];
      if (fence === null) fence = token;
      else if (fence === token) fence = null;
      return;
    }
    if (fence !== null) return;

    const heading = HEADING.exec(line);
    if (heading) {
      const value = heading[2].trim();
      if (heading[1].length === 1 && !title) title = value;
      headings.push({ level: heading[1].length, text: value, line: front.offset + index + 1 });
    }
    tagsInLine(line, tags);
  });

  const name = path.split("/").pop() ?? path;
  return {
    title: title || name.replace(/\.mdx?$/i, ""),
    aliases: front.aliases,
    tags,
    headings,
    lines,
  };
}

export interface Item {
  path: string;
  text: string;
  meta: Parsed;
}

export function parsedAll(): Item[] {
  return demoFiles.map((file) => ({
    path: file.path,
    text: file.text,
    meta: parse(file.path, file.text),
  }));
}

export function stem(path: string): string {
  const name = path.split("/").pop() ?? path;
  return name.replace(/\.(md|markdown|mdx)$/i, "");
}

/** 与后端同一套顺序：精确路径 → 唯一 basename → 别名。 */
export function resolve(target: string): string | null {
  const clean = target.split("#")[0].trim();
  if (!clean) return null;
  const lower = clean.toLowerCase();
  const direct = demoFiles.find(
    (file) => file.path.toLowerCase() === `${lower}.md` || file.path.toLowerCase() === lower,
  );
  if (direct) return direct.path;

  const byName = demoFiles.filter((file) => stem(file.path).toLowerCase() === lower);
  if (byName.length === 1) return byName[0].path;

  const byAlias = parsedAll().filter((item) =>
    item.meta.aliases.some((alias) => alias.toLowerCase() === lower),
  );
  return byAlias.length === 1 ? byAlias[0].path : null;
}

export function demoBriefs(): NoteBrief[] {
  return parsedAll().map((item) => ({
    path: item.path,
    title: item.meta.title,
    aliases: item.meta.aliases,
    tags: item.meta.tags,
    mtime: 0,
  }));
}

export function demoHeadings(path: string): Heading[] {
  return parsedAll().find((item) => item.path === path)?.meta.headings ?? [];
}

export function demoResolve(target: string): string | null {
  return resolve(target);
}
