import type { CompletionContext, CompletionResult } from "@codemirror/autocomplete";
import { vault } from "../app/vault";

/** Suggests file names after `[[` — the note-linking habit from Obsidian. */
export function wikiCompletions(context: CompletionContext): CompletionResult | null {
  const before = context.matchBefore(/\[\[[^\]\n]*$/);
  if (!before) return null;

  const files = (vault()?.nodes ?? []).filter(
    (node) => node.kind === "file" && /\.mdx?$/.test(node.name),
  );
  if (files.length === 0) return null;

  return {
    from: before.from + 2,
    options: files.map((node) => ({
      label: node.name.replace(/\.mdx?$/, ""),
      type: "text",
    })),
    validFor: /^[^\]\n]*$/,
  };
}
