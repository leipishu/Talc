import type {
  ConfigEntry,
  ConfigFieldView,
  ConfigKind,
  ConfigShape,
  Risk,
  SiteProfile,
} from "../ipc";
import { HUGO_TOML } from "./blogData";
import { readVfs, writeVfs } from "./vfs";
import { BLOG_ROOT, joinPath } from "./paths";

export const HUGO_PROFILE: SiteProfile = {
  id: "hugo",
  name: "Hugo",
  marker: "hugo.toml",
  front_matter: "yaml",
  roots: [
    { path: "content", kind: "blog" },
    { path: "content/essays", kind: "blog" },
  ],
  configs: [
    { path: "hugo.toml", format: "toml", role: "site", parse: "strict", writable: true },
    { path: "data/authors.yml", format: "yaml", role: "data", parse: "heuristic", writable: true },
    { path: "data/friends.yml", format: "yaml", role: "data", parse: "heuristic", writable: true },
    { path: "data/tags.yml", format: "yaml", role: "data", parse: "heuristic", writable: true },
  ],
  sections: {
    descriptor_names: ["_index.md"],
    index_names: ["index.md"],
    title_keys: ["title"],
    order_key: "weight",
    defaults_key: null,
    bundle: "none",
  },
  taxonomies: [
    { key: "tags", hierarchical: false },
    { key: "categories", hierarchical: true },
  ],
  template: "archetypes/default.md",
};

interface FieldSpec {
  key: string;
  labelKey: string;
  summaryKey: string;
  kind: ConfigKind;
  value: string | null;
  risk?: Risk;
  example?: string;
}

type FieldRow = [key: string, dictKey: string, kind: ConfigKind, risk?: Risk, fallback?: string];

const FIELD_ROWS: FieldRow[] = [
  ["baseURL", "baseurl", "text", "affects_urls"],
  ["title", "title", "text"],
  ["defaultContentLanguage", "defaultcontentlanguage", "text"],
  ["theme", "theme", "text", "breaks_build", "paper"],
  ["paginate", "pagination.pagersize", "number"],
  ["buildDrafts", "builddrafts", "flag", "affects_deploy", "false"],
  ["params.author", "params.author", "text"],
  ["params.description", "params.description", "text"],
  ["params.keywords", "params.keywords", "text", undefined, "城市, 写作"],
];

function getTomlValue(toml: string, key: string): string | null {
  const leaf = key.includes(".") ? key.slice(key.lastIndexOf(".") + 1) : key;
  const match = new RegExp(`^\\s*${leaf}\\s*=\\s*"?([^"\\n]+)"?\\s*$`, "m").exec(toml);
  return match ? (match[1] ?? "").trim() : null;
}

function specsForToml(toml: string): FieldSpec[] {
  return FIELD_ROWS.map(([key, dictKey, kind, risk, fallback]) => ({
    key,
    labelKey: `config.hugo.${dictKey}`,
    summaryKey: `config.hugo.${dictKey}.summary`,
    kind,
    value: getTomlValue(toml, key) ?? fallback ?? null,
    ...(risk ? { risk } : {}),
    ...(fallback ? { example: fallback } : {}),
  }));
}

export function siteConfigEntries(): ConfigEntry[] {
  const toml = readVfs(joinPath(BLOG_ROOT, "hugo.toml")) ?? HUGO_TOML;
  return specsForToml(toml).map((spec) => {
    const field: ConfigFieldView = {
      key: spec.key,
      label: spec.labelKey,
      summary: spec.summaryKey,
      kind: spec.kind,
      example: spec.example ?? null,
      options: [],
      risk: spec.risk ?? "safe",
      doc: "https://gohugo.io/configuration/",
    };
    const shape: ConfigShape = spec.value === null ? "absent" : "scalar";
    return {
      field,
      value: spec.value,
      children: [],
      shape,
      file: "hugo.toml",
      writable: true,
      known: true,
    };
  });
}

export function patchTomlKey(
  key: string,
  value: string,
): { applied: boolean; line: number | null; reason: string | null } {
  const abs = joinPath(BLOG_ROOT, "hugo.toml");
  const toml = readVfs(abs) ?? HUGO_TOML;
  const leaf = key.includes(".") ? key.slice(key.lastIndexOf(".") + 1) : key;
  const formatted = /^(?:true|false|\d+)$/.test(value) ? value : `"${value.replace(/"/g, '\\"')}"`;
  const re = new RegExp(`^([ \\t]*${leaf}\\s*=\\s*).*$`, "m");
  let next: string;
  if (re.test(toml)) next = toml.replace(re, `$1${formatted}`);
  else if (key.includes(".") && toml.includes("[params]"))
    next = toml.replace("[params]", `[params]\n${leaf} = ${formatted}`);
  else next = `${toml.trimEnd()}\n${leaf} = ${formatted}\n`;
  writeVfs(abs, next);
  const line = next.split("\n").findIndex((row) => row.includes(`${leaf} =`)) + 1;
  return { applied: true, line: line || 1, reason: null };
}
