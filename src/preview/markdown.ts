import MarkdownIt from "markdown-it";
import { parseFields, splitFrontMatter } from "../doc/frontmatter";

/** Raw HTML is disabled on purpose: the shipping build renders markdown in Rust
 *  and sanitises against a whitelist. See docs/adr/0002-markdown-pipeline.md */
const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: false,
  typographer: false,
});

export interface Article {
  title: string;
  date: string;
  tags: string[];
  html: string;
}

function asText(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

function asList(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value;
  return typeof value === "string" && value ? [value] : [];
}

export function renderBody(src: string): string {
  return md.render(splitFrontMatter(src).body);
}

export function renderArticle(src: string): Article {
  const front = splitFrontMatter(src);
  const fields = parseFields(front.inner);
  const read = (key: string) => fields.find((field) => field.key === key)?.value;

  return {
    title: asText(read("title")),
    date: asText(read("date")),
    tags: asList(read("tags")),
    html: md.render(front.body),
  };
}
