// 把 src/ui/icons.tsx 里的 16×16 描边图标抽成独立 SVG，并生成 Rust 资源表。
// 只做一次性的格式转换：JSX 里的元素本来就是合法的 SVG 子元素。
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const source = readFileSync("src/ui/icons.tsx", "utf8");
const blocks = source
  .split(/(?=export const Icon)/)
  .filter((part) => part.startsWith("export const Icon"));

const outDir = "crates/talc-desktop/assets/icons";
mkdirSync(outDir, { recursive: true });

const names = [];
for (const block of blocks) {
  const match = block.match(/export const (Icon\w+)/);
  if (!match) continue;
  const name = match[1];
  const body = block.slice(block.indexOf("svg(p,") + "svg(p,".length);

  const elements = [...body.matchAll(/<(path|circle|rect|line|polyline|polygon)\s[^>]*\/>/g)].map(
    (item) => item[0],
  );
  if (elements.length === 0) continue;

  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">',
    ...elements.map((element) => `  ${element.replace(/\s+/g, " ")}`),
    "</svg>",
    "",
  ].join("\n");

  const file = join(outDir, `${name}.svg`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, svg);
  names.push(name);
}

const rust = [
  "//! 由 tools/icons-to-svg.mjs 生成：把 src/ui/icons.tsx 的图标编译进可执行文件。",
  "",
  "#[allow(dead_code)]",
  'pub const ICON_DIR: &str = "icons";',
  "",
  "pub static ICONS: &[(&str, &[u8])] = &[",
  ...names.map((name) => `    ("${name}", include_bytes!("../assets/icons/${name}.svg")),`),
  "];",
  "",
].join("\n");

writeFileSync("crates/talc-desktop/src/icons.rs", rust);
console.log(`generated ${names.length} icons`);
