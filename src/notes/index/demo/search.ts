import type { RenameReport, ReplaceReport, SearchHit, SearchResult } from "../../../ipc/notes";
import { demoFiles, demoRename, demoRewriteLinks } from "../../demo";
import { parsedAll, stem, type Item, type Parsed } from "./parse";

/** 示例库里的搜索/替换/改名。
 *
 *  语法与 `talc-index::query` 对齐，但实现刻意保持"能看懂"的规模：
 *  这里的目标是让浏览器里的面板有真实数据可看，不是替代后端。 */

export interface ParsedQuery {
  terms: { text: string; phrase: boolean }[];
  negated: string[];
  tags: string[];
  negatedTags: string[];
  paths: string[];
  files: string[];
  sections: string[];
  lines: number[];
  task: boolean | null;
  matchCase: boolean;
}

function emptyQuery(): ParsedQuery {
  return {
    terms: [],
    negated: [],
    tags: [],
    negatedTags: [],
    paths: [],
    files: [],
    sections: [],
    lines: [],
    task: null,
    matchCase: false,
  };
}

type Filter = (query: ParsedQuery, value: string, negated: boolean) => void;

const FILTERS: Record<string, Filter> = {
  tag: (query, value, negated) => {
    (negated ? query.negatedTags : query.tags).push(value.replace(/^#/, ""));
  },
  path: (query, value) => query.paths.push(value),
  file: (query, value) => query.files.push(value),
  section: (query, value) => query.sections.push(value),
  line: (query, value) => {
    const line = Number(value);
    if (Number.isFinite(line) && line > 0) query.lines.push(line);
  },
  task: (query, value) => {
    query.task = value === "done" || value === "completed";
  },
};

export function parseQuery(input: string): ParsedQuery {
  const query = emptyQuery();
  const tokens = input.match(/"[^"]*"|\S+/g) ?? [];

  for (const token of tokens) {
    if (token.toLowerCase() === "match-case") {
      query.matchCase = true;
      continue;
    }
    const negated = token.startsWith("-") && token.length > 1;
    const body = negated ? token.slice(1) : token;
    const at = body.indexOf(":");
    const filter = at > 0 ? FILTERS[body.slice(0, at).toLowerCase()] : undefined;

    if (filter) {
      filter(query, body.slice(at + 1), negated);
      continue;
    }
    if (!negated && body.startsWith("#") && body.length > 1) {
      query.tags.push(body.slice(1));
      continue;
    }
    const text = body.replace(/^"|"$/g, "").trim();
    if (!text) continue;
    if (negated) query.negated.push(text);
    else query.terms.push({ text, phrase: token.startsWith('"') });
  }

  return query;
}

function hasTag(tags: string[], wanted: string): boolean {
  const lower = wanted.toLowerCase();
  return tags.some((tag) => {
    const value = tag.toLowerCase();
    return value === lower || value.startsWith(`${lower}/`);
  });
}

function lowerIncludes(haystack: string, needle: string): boolean {
  return haystack.toLowerCase().includes(needle.toLowerCase());
}

function metaPasses(item: Item, query: ParsedQuery): boolean {
  const { meta } = item;
  if (!query.tags.every((tag) => hasTag(meta.tags, tag))) return false;
  if (query.negatedTags.some((tag) => hasTag(meta.tags, tag))) return false;
  if (!query.paths.every((path) => lowerIncludes(item.path, path))) return false;
  const name = item.path.split("/").pop() ?? item.path;
  if (!query.files.every((file) => lowerIncludes(name, file))) return false;
  if (query.task !== null && !meta.lines.some((line) => /^\s*[-*+]\s+\[[ xX]\]/.test(line))) {
    return false;
  }
  return true;
}

function sectionRanges(meta: Parsed, query: ParsedQuery): [number, number][] | null {
  if (query.sections.length === 0) return null;
  const out: [number, number][] = [];
  meta.headings.forEach((heading, index) => {
    if (!query.sections.some((section) => lowerIncludes(heading.text, section))) return;
    const next = meta.headings.slice(index + 1).find((item) => item.level <= heading.level);
    out.push([heading.line, next ? next.line : Number.MAX_SAFE_INTEGER]);
  });
  return out;
}

interface Scan {
  hits: SearchHit[];
  complete: boolean;
}

function scanItem(item: Item, query: ParsedQuery): Scan {
  const fold = (text: string): string => (query.matchCase ? text : text.toLowerCase());
  const ranges = sectionRanges(item.meta, query);
  const hits: SearchHit[] = [];
  let found = query.terms.length === 0;

  item.meta.lines.forEach((line, index) => {
    const number = index + 1;
    if (query.lines.length > 0 && !query.lines.includes(number)) return;
    if (ranges && !ranges.some(([start, end]) => number >= start && number < end)) return;
    if (query.negated.some((term) => fold(line).includes(fold(term)))) return;

    const spans: { start: number; end: number }[] = [];
    for (const term of query.terms) {
      const hay = fold(line);
      const needle = fold(term.text);
      let from = 0;
      for (;;) {
        const at = hay.indexOf(needle, from);
        if (at < 0) break;
        spans.push({ start: at, end: at + needle.length });
        from = at + Math.max(1, needle.length);
      }
    }
    if (spans.length === 0) return;
    found = true;
    spans.sort((a, b) => a.start - b.start);
    hits.push({ path: item.path, title: item.meta.title, line: number, text: line, spans });
  });

  return { hits, complete: found };
}

function isEmptyQuery(query: ParsedQuery): boolean {
  return (
    query.terms.length === 0 &&
    query.negated.length === 0 &&
    query.tags.length === 0 &&
    query.negatedTags.length === 0 &&
    query.paths.length === 0 &&
    query.files.length === 0 &&
    query.sections.length === 0 &&
    query.lines.length === 0 &&
    query.task === null
  );
}

export function demoSearch(input: string, limit: number): SearchResult {
  const query = parseQuery(input);
  const empty: SearchResult = { hits: [], total: 0, files: 0, truncated: false };
  if (isEmptyQuery(query)) return empty;

  const hits: SearchHit[] = [];
  let total = 0;
  let files = 0;

  for (const item of parsedAll()) {
    if (!metaPasses(item, query)) continue;
    const scan = scanItem(item, query);
    if (!scan.complete) continue;

    files += 1;
    const lines =
      scan.hits.length > 0
        ? scan.hits
        : [{ path: item.path, title: item.meta.title, line: 1, text: "", spans: [] }];
    total += lines.length;
    for (const hit of lines) {
      if (hits.length < limit) hits.push(hit);
    }
  }

  return { hits, total, files, truncated: total > hits.length };
}

/** 示例库里的替换：直接改内存正文，返回与后端同形状的报告。 */
export function demoReplace(input: string, replacement: string, skip: string[]): ReplaceReport {
  const query = parseQuery(input);
  const paths = new Set(demoSearch(input, 1000).hits.map((hit) => hit.path));
  const report: ReplaceReport = { files: [], count: 0, skipped: [] };

  for (const path of paths) {
    if (skip.includes(path)) {
      report.skipped.push(path);
      continue;
    }
    const file = demoFiles.find((item) => item.path === path);
    if (!file) continue;

    let hits = 0;
    for (const term of query.terms) {
      const pattern = new RegExp(
        term.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        query.matchCase ? "g" : "gi",
      );
      file.text = file.text.replace(pattern, () => {
        hits += 1;
        return replacement;
      });
    }
    if (hits > 0) {
      report.files.push(path);
      report.count += hits;
    }
  }

  return report;
}

/** 示例库里的改名：移动文件 + 改引用，报告与后端同形状。 */
export function demoRenameNote(from: string, to: string, updateLinks: boolean): RenameReport {
  const stemFrom = stem(from);
  const stemTo = stem(to);
  const before = demoFiles.filter((file) => file.text.includes(`[[${stemFrom}`)).length;
  demoRename(from, to);
  const files = updateLinks && stemFrom !== stemTo ? demoRewriteLinks(stemFrom, stemTo) : [];
  return { files, rewritten: updateLinks ? before : 0, skipped: [] };
}
