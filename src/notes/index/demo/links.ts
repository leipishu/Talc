import type { BacklinkRef, LinkInfo, OutgoingRef, TagNode } from "../../../ipc/notes";
import { parsedAll, resolve } from "./parse";

/** 示例库里的链接与标签：形状与 `talc-index` 返回的完全一致。 */

const WIKI = /!?\[\[([^\]\n]+)\]\]/g;

export function demoLinks(path: string): LinkInfo {
  const backlinks: BacklinkRef[] = [];
  const outgoing: OutgoingRef[] = [];

  for (const item of parsedAll()) {
    item.meta.lines.forEach((line, index) => {
      WIKI.lastIndex = 0;
      for (;;) {
        const match = WIKI.exec(line);
        if (!match) break;
        const target = match[1].split("|")[0].split("#")[0].trim();
        if (!target) continue;
        const resolved = resolve(target);
        const embed = match[0].startsWith("!");

        if (item.path === path) {
          outgoing.push({ target, resolved, line: index + 1, text: line.trim(), embed });
        }
        if (resolved === path && item.path !== path) {
          backlinks.push({ path: item.path, line: index + 1, text: line.trim(), embed });
        }
      }
    });
  }

  return { backlinks, outgoing };
}

export function demoTags(): TagNode[] {
  const counts = new Map<string, Set<string>>();

  for (const item of parsedAll()) {
    for (const tag of item.meta.tags) {
      let prefix = "";
      for (const part of tag.split("/").filter(Boolean)) {
        prefix = prefix ? `${prefix}/${part}` : part;
        const set = counts.get(prefix) ?? new Set<string>();
        set.add(item.path);
        counts.set(prefix, set);
      }
    }
  }

  const build = (base: string): TagNode[] =>
    [...counts.keys()]
      .filter((tag) => {
        if (!tag.startsWith(base ? `${base}/` : "")) return false;
        const rest = tag.slice(base ? base.length + 1 : 0);
        return !rest.includes("/");
      })
      .sort()
      .map((tag) => ({
        name: tag.split("/").pop() ?? tag,
        count: counts.get(tag)?.size ?? 0,
        children: build(tag),
      }));

  return build("");
}
