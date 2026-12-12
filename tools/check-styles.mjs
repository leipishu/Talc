#!/usr/bin/env node
// 样式一致性校验 —— RFC-0010 §5
//
//   node tools/check-styles.mjs            # 检查
//   node tools/check-styles.mjs --update   # 把当前状态写成新的基线（只允许变小）
//
// 硬规则（违反即失败，基线不能放宽）：
//   R1  border-radius 不许写字面量数字（50% 圆形除外）
//   R2  transition / animation 简写里不许写字面量时长
//   R3  z-index 不许写字面量数字（0 与 auto 除外）
//   R4  不许写 outline: none / outline: 0（键盘焦点会被吞掉）
//   R5  交互组件类必须同时有 :hover 与 :active
//   R10 字号不许低于 11px（--fs-meta）：11 以下在 100% 缩放下已经读不清，
//       以前散落过 9 / 9.5 / 10 / 10.5 四档，全靠人工回捞
//
// 棘轮（基线只允许变小）：
//   R6  布局文件里的外观属性条数
//   R7  !important 条数
//   R8  类名总数
//   R9  CSS 总行数
//
// 为什么要有这个脚本：约定只写在注释里，下一个提交就会忘掉。项目里已经有
// check:lines / check:codes / check:ipc 三个同款棘轮，这是第四个。

import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = "src";
const TOKENS = "src/styles/tokens.css";
const KIT = "src/styles/kit.css";
const BASELINE = "tools/style-baseline.json";

/** 布局文件：只该回答"放在哪、多大"，不该回答"长什么样"。 */
const LAYOUT_FILES = ["src/styles/app.css", "src/styles/panels.css", "src/notes/styles/notes.css"];

/** 交互契约类：出现在 kit.css 里就必须同时有 hover 与 active。
 *  组件层所有可点元素都挂 .ui-hit / .ui-row，所以这两条就是全部契约。 */
const INTERACTIVE = ["ui-hit", "ui-row"];

/** 布局文件里算作"外观"的属性。 */
const LOOK_PROPS = [
  "color",
  "background",
  "border-radius",
  "box-shadow",
  "transition",
  "animation",
];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (name.endsWith(".css")) out.push(path);
  }
  return out;
}

function key(path) {
  return relative(".", path).split(sep).join("/");
}

function countLines(text) {
  if (text === "") return 0;
  const trimmed = text.endsWith("\n") ? text.slice(0, -1) : text;
  return trimmed.split("\n").length;
}

/** 去掉注释，避免注释里的示例代码被当成违规。 */
function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, " "));
}

function lineOf(text, index) {
  return text.slice(0, index).split("\n").length;
}

const files = walk(ROOT).sort();
const update = process.argv.includes("--update");

const radius = [];
const duration = [];
const zindex = [];
const outline = [];
const important = [];
const lookProps = [];
const tiny = [];
const classes = new Set();

let totalLines = 0;
let declarations = 0;

for (const path of files) {
  const name = key(path);
  const raw = readFileSync(path, "utf8");
  const text = stripComments(raw);
  const isTokens = name === TOKENS;

  totalLines += countLines(raw);

  for (const match of text.matchAll(/(^|\n)\s*([^\n{}]*?)\s*\{/g)) {
    for (const cls of match[2].matchAll(/\.([a-zA-Z][a-zA-Z0-9_-]*)/g)) {
      // is-* 是状态修饰词、m-* 是动效工具，都是封闭词表，不算"新类名"；
      // 否则每加一个组件就虚增一批，棘轮会逼着人不去复用它们。
      if (cls[1].startsWith("is-") || cls[1].startsWith("m-")) continue;
      classes.add(cls[1]);
    }
  }

  // 声明条数：只数 `property: value;` 这一整行。注释与选择器都不算，
  // 所以写注释不会被惩罚，删掉重复规则才看得见收益。
  for (const match of text.matchAll(/^\s*(?:--)?[a-z][a-z-]*\s*:\s*[^;{}]+;\s*$/gm)) {
    declarations += 1;
  }

  for (const match of text.matchAll(/border-radius:\s*([0-9.]+)(px)?/g)) {
    if (isTokens) continue;
    radius.push({ name, line: lineOf(text, match.index), text: match[0].trim() });
  }

  for (const match of text.matchAll(/^\s*(?:transition|animation):[^;]*/gm)) {
    if (isTokens) continue;
    // 只认非零时长：`visibility 0s` 是离散属性的常规写法，不算字面量。
    const times = [...match[0].matchAll(/([0-9]*\.?[0-9]+)(m?s)\b/g)];
    if (!times.some((time) => Number(time[1]) > 0)) continue;
    duration.push({ name, line: lineOf(text, match.index), text: match[0].trim() });
  }

  for (const match of text.matchAll(/z-index:\s*(-?[0-9]+)/g)) {
    if (isTokens) continue;
    if (match[1] === "0") continue;
    zindex.push({ name, line: lineOf(text, match.index), text: match[0].trim() });
  }

  // R10：字号下限。--fs-meta 是 11px，低于它就不再是"小字"，是读不清。
  for (const match of text.matchAll(/font-size:\s*([0-9.]+)px/g)) {
    if (Number(match[1]) >= 11) continue;
    tiny.push({ name, line: lineOf(text, match.index), text: match[0].trim() });
  }

  for (const match of text.matchAll(/outline:\s*(none|0)\b/g)) {
    // 组件层允许：.ui-input / .ui-select 用 border + box-shadow 自己画焦点环，
    // 这是 sanctioned 写法。旧代码不许再新增。
    if (isTokens || name === KIT) continue;
    outline.push({ name, line: lineOf(text, match.index), text: match[0].trim() });
  }

  for (const match of text.matchAll(/!important/g)) {
    important.push({ name, line: lineOf(text, match.index) });
  }

  if (LAYOUT_FILES.includes(name)) {
    for (const prop of LOOK_PROPS) {
      const pattern = new RegExp(`^\\s*${prop}:`, "gm");
      for (const match of text.matchAll(pattern)) {
        lookProps.push({ name, line: lineOf(text, match.index), prop });
      }
    }
  }
}

/** R5：交互类必须同时有 hover 与 active。 */
const missing = [];
if (existsSync(KIT)) {
  const kit = stripComments(readFileSync(KIT, "utf8"));
  for (const cls of INTERACTIVE) {
    const base = new RegExp(`\\.${cls}(?![a-zA-Z0-9_-])`);
    if (!base.test(kit)) continue;
    for (const state of [":hover", ":active"]) {
      const rule = new RegExp(`\\.${cls}[^{,]*${state}`, "g");
      if (!rule.test(kit)) missing.push(`.${cls} 缺少 ${state}`);
    }
  }
}

const current = {
  lookProps: lookProps.length,
  important: important.length,
  classes: classes.size,
  declarations,
};

const baseline = existsSync(BASELINE)
  ? JSON.parse(readFileSync(BASELINE, "utf8"))
  : {
      radius: radius.length,
      duration: duration.length,
      zindex: zindex.length,
      outline: outline.length,
      ...current,
    };

const hard = [
  {
    id: "R1",
    label: "border-radius 字面量",
    items: radius,
    budget: baseline.radius,
    hint: "改用 var(--r-*) 令牌。",
  },
  {
    id: "R2",
    label: "transition/animation 字面量时长",
    items: duration,
    budget: baseline.duration,
    hint: "改用 var(--t-*) 令牌。",
  },
  {
    id: "R3",
    label: "z-index 字面量",
    items: zindex,
    budget: baseline.zindex,
    hint: "改用 var(--z-*) 令牌。",
  },
  {
    id: "R4",
    label: "outline: none",
    items: outline,
    budget: baseline.outline,
    hint: "改用全局 :focus-visible，或按 .ui-input 的 border + box-shadow 画焦点环。",
  },
  {
    id: "R10",
    label: "字号低于 11px",
    items: tiny,
    budget: 0,
    hint: "改用 var(--fs-meta)（11px）及以上；低于 11px 在 100% 缩放下读不清。",
  },
];

const ratchet = [
  { id: "R6", label: "布局文件里的外观属性", value: current.lookProps, budget: baseline.lookProps },
  { id: "R7", label: "!important", value: current.important, budget: baseline.important },
  { id: "R8", label: "类名总数", value: current.classes, budget: baseline.classes },
  { id: "R9", label: "CSS 声明条数", value: current.declarations, budget: baseline.declarations },
];

let failed = false;

for (const rule of hard) {
  if (rule.items.length <= rule.budget) continue;
  failed = true;
  console.error(`\n${rule.id} ${rule.label}：${rule.items.length} 处，基线 ${rule.budget}`);
  for (const item of rule.items.slice(0, 12)) {
    console.error(`  ${item.name}:${item.line}  ${item.text}`);
  }
  if (rule.items.length > 12) console.error(`  …… 还有 ${rule.items.length - 12} 处`);
  console.error(`  ${rule.hint}`);
}

if (missing.length > 0) {
  failed = true;
  console.error(`\nR5 交互组件缺状态：`);
  for (const item of missing) console.error(`  ${item}`);
}

for (const rule of ratchet) {
  if (rule.value <= rule.budget) continue;
  failed = true;
  console.error(`\n${rule.id} ${rule.label}：${rule.value}，基线 ${rule.budget}（棘轮只允许变小）`);
  console.error("  把新增的东西放进 kit.css，或先还掉等量的旧账。");
}

if (update) {
  const next = {
    radius: Math.min(radius.length, baseline.radius ?? radius.length),
    duration: Math.min(duration.length, baseline.duration ?? duration.length),
    zindex: Math.min(zindex.length, baseline.zindex ?? zindex.length),
    outline: Math.min(outline.length, baseline.outline ?? outline.length),
    lookProps: Math.min(current.lookProps, baseline.lookProps ?? current.lookProps),
    important: Math.min(current.important, baseline.important ?? current.important),
    classes: Math.min(current.classes, baseline.classes ?? current.classes),
    declarations: Math.min(current.declarations, baseline.declarations ?? current.declarations),
  };
  writeFileSync(BASELINE, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`基线已更新：${BASELINE}`);
  console.log(JSON.stringify(next));
}

if (!update) {
  console.log(
    `样式检查：${files.length} 个 CSS 文件、${current.declarations} 条声明、${current.classes} 个类名；` +
      `字面量 圆角 ${radius.length} / 时长 ${duration.length} / 层级 ${zindex.length} / 焦点 ${outline.length}`,
  );
  if (!failed) console.log("全部通过。");
}

if (failed && !update) process.exit(1);
