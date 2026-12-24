#!/usr/bin/env node
// Demo 一致性静态契约检查（零依赖，Node 22 直接运行）：
//
//   node tools/check-demo-consistency.mjs
//
// 目标：应用样式、IPC、模式或内容演进时，浏览器 Demo 与内嵌官网 Demo 不会悄悄退化。
//   1. IPC 契约：前端 `src/ipc/` 调用的每条命令都有内存 mock（或明确声明由前端演示索引接管），
//      且每个 mock handler 都对应 Rust `generate_handler!` 中真实注册的命令（拦截改名残留）。
//   2. 桥接协议：`bridge.ts` 与官网 `DemoEmbed.vue` 的 postMessage 类型与三种模式保持一致。
//   3. 示例内容：双链（含别名、#标题、^块引用）可解析、图片资源存在、初始会话打开的文件存在。
//      刻意保留的未解析链接只允许出现在白名单 `INTENTIONAL_UNRESOLVED` 中。
//   4. 主题令牌：官网 `custom.css` 的 `--talc-*` 基色与 `src/styles/tokens.css` 保持一致，
//      应用改主色或底色时 CI 直接报出差异，提醒同步官网视觉令牌。

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";

const ROOT = process.cwd();
const problems = [];
const notes = [];

function fail(section, message) {
  problems.push(`[${section}] ${message}`);
}

function read(path) {
  return readFileSync(join(ROOT, path), "utf8");
}

function walk(dir, out = []) {
  const abs = join(ROOT, dir);
  if (!existsSync(abs)) return out;
  for (const name of readdirSync(abs)) {
    const rel = `${dir}/${name}`;
    const full = join(ROOT, rel);
    if (statSync(full).isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}

/** 去掉注释与字符串内容后，按顶层逗号切分对象字面量条目，提取键名。 */
function topLevelKeys(objectLiteralBody) {
  const keys = [];
  let chunk = "";
  const chunks = [];
  let depth = 0;
  let i = 0;
  while (i < objectLiteralBody.length) {
    const ch = objectLiteralBody[i];
    const next = objectLiteralBody[i + 1];
    if (ch === "/" && next === "/") {
      while (i < objectLiteralBody.length && objectLiteralBody[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (
        i < objectLiteralBody.length &&
        !(objectLiteralBody[i] === "*" && objectLiteralBody[i + 1] === "/")
      )
        i += 1;
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      chunk += ch;
      i += 1;
      while (i < objectLiteralBody.length && objectLiteralBody[i] !== quote) {
        if (objectLiteralBody[i] === "\\") {
          chunk += objectLiteralBody[i] ?? "";
          i += 1;
        }
        chunk += objectLiteralBody[i] ?? "";
        i += 1;
      }
      chunk += objectLiteralBody[i] ?? "";
      i += 1;
      continue;
    }
    if (ch === "/") {
      const prev = chunk.trimEnd().slice(-1);
      if (
        prev === "(" ||
        prev === "=" ||
        prev === ":" ||
        prev === "," ||
        prev === "!" ||
        prev === "" ||
        prev === "{"
      ) {
        i += 1;
        let inClass = false;
        while (i < objectLiteralBody.length) {
          const rc = objectLiteralBody[i];
          if (rc === "\\") i += 1;
          else if (rc === "[") inClass = true;
          else if (rc === "]") inClass = false;
          else if (rc === "/" && !inClass) break;
          chunk += objectLiteralBody[i] ?? "";
          i += 1;
        }
        while (i < objectLiteralBody.length && /[a-z]/.test(objectLiteralBody[i] ?? "")) i += 1;
        chunk += "/";
        continue;
      }
    }
    if (ch === "{" || ch === "(" || ch === "[") depth += 1;
    if (ch === "}" || ch === ")" || ch === "]") depth -= 1;
    if (ch === "," && depth === 0) {
      chunks.push(chunk);
      chunk = "";
    } else {
      chunk += ch;
    }
    i += 1;
  }
  if (chunk.trim()) chunks.push(chunk);

  for (const item of chunks) {
    const trimmed = item.trim();
    if (!trimmed || trimmed.startsWith("...")) continue;
    const m = /^(?:["']([a-zA-Z0-9_]+)["']|([a-zA-Z0-9_]+))\s*:/.exec(trimmed);
    if (m) keys.push(m[1] ?? m[2]);
  }
  return keys;
}

function extractObjectLiteral(source, openBraceIndex) {
  let depth = 0;
  let i = openBraceIndex;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i += 1;
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      i += 1;
      while (i < source.length && source[i] !== quote) {
        if (source[i] === "\\") i += 1;
        i += 1;
      }
      i += 1;
      continue;
    }
    if (ch === "/") {
      const before = source.slice(openBraceIndex, i).trimEnd().slice(-1);
      if (
        before === "(" ||
        before === "=" ||
        before === ":" ||
        before === "," ||
        before === "!" ||
        before === "{" ||
        before === ""
      ) {
        i += 1;
        let inClass = false;
        while (i < source.length) {
          const rc = source[i];
          if (rc === "\\") i += 1;
          else if (rc === "[") inClass = true;
          else if (rc === "]") inClass = false;
          else if (rc === "/" && !inClass) break;
          i += 1;
        }
        while (i < source.length && /[a-z]/.test(source[i] ?? "")) i += 1;
        i += 1;
        continue;
      }
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(openBraceIndex + 1, i);
    }
    i += 1;
  }
  return "";
}

function collectMockKeys() {
  const keys = new Set();
  for (const file of readdirSync(join(ROOT, "src/demo")).filter((name) => name.endsWith(".ts"))) {
    const source = read(`src/demo/${file}`);
    const pattern = /(?:export\s+)?const\s+(?:\w*[Hh]andlers|HANDLERS)\s*(?::[^=]+)?=\s*\{/g;
    for (const match of source.matchAll(pattern)) {
      const openIndex = match.index + match[0].lastIndexOf("{");
      for (const key of topLevelKeys(extractObjectLiteral(source, openIndex))) keys.add(key);
    }
  }
  return keys;
}

function rustRegisteredCommands() {
  const lib = read("src-tauri/src/lib.rs").replace(/\/\/[^\n]*/g, "");
  const match = /generate_handler!\[([\s\S]*?)\]/.exec(lib);
  if (!match) throw new Error("未能在 src-tauri/src/lib.rs 找到 generate_handler! 列表");
  return new Set(
    match[1]
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => item.split("::").pop()),
  );
}

function frontendInvokedCommands() {
  const invoked = new Set();
  for (const file of readdirSync(join(ROOT, "src/ipc")).filter((name) => name.endsWith(".ts"))) {
    const source = read(`src/ipc/${file}`);
    for (const match of source.matchAll(/invoke(?:<[\s\S]*?>)?\(\s*"([^"]+)"/g)) {
      invoked.add(match[1]);
    }
  }
  return invoked;
}

// 由 `src/notes/index/api.ts` 的 `isDemoVault(root)` 分支直接用内存演示索引处理、不发 IPC 的命令。
const LOCAL_INDEX_COMMANDS = new Set([
  "notes_search",
  "notes_replace",
  "notes_links",
  "notes_headings",
  "notes_tags",
  "notes_rename",
  "notes_resolve",
  "notes_graph",
]);

function checkIpcContract() {
  const mockKeys = collectMockKeys();
  const rustCommands = rustRegisteredCommands();
  const invoked = frontendInvokedCommands();
  const section = "IPC";

  if (mockKeys.size < 110) {
    fail(section, `mock handler 提取数量异常（仅 ${mockKeys.size} 个），请检查静态解析器是否失效`);
  }
  for (const cmd of invoked) {
    if (cmd.startsWith("plugin:")) continue;
    if (!mockKeys.has(cmd) && !LOCAL_INDEX_COMMANDS.has(cmd)) {
      fail(
        section,
        `前端 src/ipc/ 调用了 \`${cmd}\`，但 src/demo/ 没有对应 mock handler（演示环境会静默返回 null）`,
      );
    }
  }
  for (const key of mockKeys) {
    if (!rustCommands.has(key)) {
      fail(
        section,
        `src/demo/ 中的 mock \`${key}\` 未在 Rust generate_handler! 注册，可能是改名后的残留键`,
      );
    }
  }

  const api = read("src/notes/index/api.ts");
  const demoGuards = (api.match(/if \(isDemoVault\(root\)\)/g) ?? []).length;
  if (demoGuards < LOCAL_INDEX_COMMANDS.size) {
    fail(
      section,
      `src/notes/index/api.ts 的 isDemoVault 本地接管分支减少到 ${demoGuards} 处，需同步检查本地接管命令清单`,
    );
  }

  const bridge = read("src/demo/bridge.ts");
  for (const type of ["talc-demo-mode", "talc-demo-theme", "talc-demo-ready"]) {
    if (!bridge.includes(`"${type}"`))
      fail("协议", `src/demo/bridge.ts 缺少 postMessage 消息类型 ${type}`);
  }

  const typesSource = read("src/app/modes/types.ts");
  if (!/ModeId\s*=\s*"blog"\s*\|\s*"notes"\s*\|\s*"simple"/.test(typesSource)) {
    fail("协议", "src/app/modes/types.ts 的 ModeId 联合类型发生变化，请同步官网模式切换器");
  }

  // 关键返回结构形状抽查：防止 ts-rs 字段改名后 mock 仍返回旧字段。
  if (!/isDefault:\s*false/.test(read("src/demo/vfsMock.ts"))) {
    fail(section, "vfsMock.ts 的 file_assoc_status 返回值缺少 Association.isDefault 字段");
  }
  notes.push(
    `IPC：前端调用 ${invoked.size} 条，内存 mock ${mockKeys.size} 条，Rust 注册 ${rustCommands.size} 条`,
  );
}

function checkWebsiteBridgeAndTokens() {
  const siteRoot = process.env.TALC_WEBSITE_DIR || join(ROOT, "talc-website");
  const siteThemeDir = join(siteRoot, ".vitepress/theme");
  if (!existsSync(siteThemeDir)) {
    notes.push("官网子模块尚未包含 .vitepress/theme，跳过官网协议与令牌同步检查");
    return;
  }
  const componentPath = join(siteThemeDir, "components/DemoEmbed.vue");
  if (!existsSync(componentPath)) {
    fail("协议", `缺少内嵌 Demo 组件 ${componentPath}`);
  } else {
    const component = readFileSync(componentPath, "utf8");
    for (const token of [
      "talc-demo-mode",
      "talc-demo-theme",
      "talc-demo-ready",
      '"blog"',
      '"notes"',
      '"simple"',
    ]) {
      if (!component.includes(token))
        fail("协议", `${componentPath} 未使用协议标识或模式 ${token}`);
    }
  }

  const tokensCss = read("src/styles/tokens.css");
  const darkBlock = /\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/.exec(tokensCss)?.[1] ?? "";
  const lightBlock = /\[data-theme="light"\]\s*\{([\s\S]*?)\n\}/.exec(tokensCss)?.[1] ?? "";

  function hexIn(block, name) {
    const line = new RegExp(`${name}:\\s*([^;]+);`).exec(block)?.[1] ?? "";
    return /#[0-9a-fA-F]{6}\b/.exec(line)?.[0]?.toLowerCase() ?? null;
  }

  const customPath = join(siteThemeDir, "custom.css");
  if (!existsSync(customPath)) {
    fail("令牌", `缺少官网样式令牌文件 ${customPath}`);
    return;
  }
  const customCss = readFileSync(customPath, "utf8");

  const expectedPairs = [
    ["--talc-accent-base", hexIn(tokensCss, "--accent-base")],
    ["--talc-dark-bg-win", hexIn(darkBlock, "--bg-win")],
    ["--talc-dark-bg-bar", hexIn(darkBlock, "--bg-bar")],
    ["--talc-dark-bg-canvas", hexIn(darkBlock, "--bg-canvas")],
    ["--talc-dark-text-1", hexIn(darkBlock, "--text-1")],
    ["--talc-light-bg-win", hexIn(lightBlock, "--bg-win")],
    ["--talc-light-bg-canvas", hexIn(lightBlock, "--bg-canvas")],
    ["--talc-light-text-1", hexIn(lightBlock, "--text-1")],
  ];
  for (const [cssVar, expectedHex] of expectedPairs) {
    if (!expectedHex) {
      fail("令牌", `未能从 tokens.css 提取 ${cssVar} 对应的基色`);
      continue;
    }
    const actual = new RegExp(`${cssVar}:\\s*(#[0-9a-fA-F]{6})`)
      .exec(customCss)?.[1]
      ?.toLowerCase();
    if (actual !== expectedHex) {
      fail(
        "令牌",
        `${customPath} 的 ${cssVar}=${actual ?? "未定义"} 与应用 tokens.css 最新值 ${expectedHex} 不一致，请同步官网主题令牌`,
      );
    }
  }
  notes.push(`令牌：已核对 ${expectedPairs.length} 项核心基色与应用 tokens.css 同步`);

  // ── 官网视觉与文案约定（CI 固化，防回退） ──
  const SKIP_DIRS = new Set([
    "node_modules",
    "dist",
    "cache",
    ".cache",
    ".talc-src",
    "docs",
    "public",
    ".github",
  ]);
  function walkSite(dir, out = []) {
    if (!existsSync(dir)) return out;
    for (const name of readdirSync(dir)) {
      if (SKIP_DIRS.has(name)) continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walkSite(full, out);
      else out.push(full);
    }
    return out;
  }
  const siteFiles = walkSite(siteRoot).filter(
    (file) => /\.(?:md|vue|ts|css)$/.test(file) && !file.endsWith("README.md"),
  );

  // 1) 移除「本地优先 / local-first」类宣传表达。
  for (const file of siteFiles) {
    const text = readFileSync(file, "utf8");
    if (/本地优先|local[\s-]first/i.test(text)) {
      fail(
        "文案",
        `${file} 仍含「本地优先 / local-first」表达，宣传标语请统一为「一个全能的Markdown编辑器」`,
      );
    }
  }

  // 2) 全站只允许一处光晕：首屏晶体背后的 .talc-hero__halo（明暗两套规则共用同一元素），
  //    其余任何组件 / 样式文件不得出现 radial-gradient，也不得有绿色 box-shadow 光晕。
  const themeFiles = walkSite(siteThemeDir).filter((file) => /\.(?:vue|css)$/.test(file));
  for (const file of themeFiles) {
    const text = readFileSync(file, "utf8");
    if (/box-shadow:[^;]*(?:94,\s*122,\s*102|147,\s*178,\s*154)/.test(text)) {
      fail("样式", `${file} 存在绿色 box-shadow 光晕，请改为中性阴影`);
    }
    if (!text.includes("radial-gradient(")) continue;
    if (basename(file) !== "HomePage.vue") {
      fail("样式", `${file} 出现 radial-gradient 光晕；全站仅允许首屏晶体背后的 .talc-hero__halo`);
      continue;
    }
    // 逐个 CSS 规则块核对：带 radial-gradient 的块必须属于 .talc-hero__halo。
    for (const block of text.split("}")) {
      if (!block.includes("radial-gradient(")) continue;
      if (!block.includes(".talc-hero__halo")) {
        fail("样式", "HomePage.vue 中的 radial-gradient 只允许写在 .talc-hero__halo 规则里");
      }
    }
  }

  // 3) 中英文标语与英文站页面齐全。
  const homeVue = readFileSync(join(siteThemeDir, "components/HomePage.vue"), "utf8");
  const configTs = readFileSync(join(siteRoot, ".vitepress/config.ts"), "utf8");
  for (const slogan of ["一个全能的Markdown编辑器", "An all-in-one Markdown editor"]) {
    if (!homeVue.includes(slogan) || !configTs.includes(slogan)) {
      fail("文案", `首页或站点配置缺少宣传标语「${slogan}」`);
    }
  }
  if (homeVue.includes("写博客，记笔记")) {
    fail("文案", "首页仍包含旧版标题「写博客，记笔记」，请使用花体字大标题 + 标语结构");
  }
  if (homeVue.includes("talc-localnav") || homeVue.includes("talc-metrics")) {
    fail("布局", "首页只保留原有单层全局导航，不要添加第二层分区导航或大数字指标带");
  }
  const heroBtnRule = /\.talc-hero__btn\s*\{([^}]*)\}/.exec(homeVue)?.[1] ?? "";
  if (
    !heroBtnRule ||
    heroBtnRule.includes("border-radius: 999px") ||
    !heroBtnRule.includes("border-radius: 9px")
  ) {
    fail("样式", "首页按钮需保持应用风格（9px 圆角），不要使用苹果式胶囊按钮");
  }
  // 对比区：必须是独立的互动对比组件（左侧 Talc、右侧选择对手、下方展示结果），且双方都带应用图标。
  const comparePath = join(siteThemeDir, "components/CompareWidget.vue");
  if (!existsSync(comparePath)) {
    fail("对比", "缺少互动对比组件 CompareWidget.vue");
  } else {
    const compareVue = readFileSync(comparePath, "utf8");
    if (!homeVue.includes("CompareWidget")) {
      fail("对比", "首页需挂载互动对比组件 CompareWidget");
    }
    for (const token of ["selectedId", "EditorIcon", "BrandMark", "VS"]) {
      if (!compareVue.includes(token)) {
        fail(
          "对比",
          `CompareWidget.vue 缺少互动对比要素 ${token}（左侧 Talc、右侧选择、下方结果与图标）`,
        );
      }
    }
    if (homeVue.includes("talc-compare__table") || compareVue.includes("talc-compare__table")) {
      fail("对比", "对比区只保留一套互动对比，不要同时保留旧矩阵表格");
    }
  }
  // DECLAUDE 与页脚宣传标语：由全站自定义页脚 SiteFooter 承担。
  const footerPath = join(siteThemeDir, "components/SiteFooter.vue");
  if (!existsSync(footerPath)) {
    fail("页脚", "缺少自定义页脚组件 SiteFooter.vue");
  } else {
    const footerVue = readFileSync(footerPath, "utf8");
    for (const token of ["DECLAUDE", "一个全能的Markdown编辑器", "An all-in-one Markdown editor"]) {
      if (!footerVue.includes(token)) fail("页脚", `SiteFooter.vue 缺少 ${token}`);
    }
    const layoutVuePath = join(siteThemeDir, "Layout.vue");
    if (!existsSync(layoutVuePath) || !readFileSync(layoutVuePath, "utf8").includes("SiteFooter")) {
      fail("页脚", "Layout.vue 需挂载 SiteFooter（DECLAUDE 与页脚标语在全站生效）");
    }
  }
  if (/文件永远属于你|Your files stay yours/.test(configTs)) {
    fail("文案", "页脚需使用宣传标语，不能保留旧文案「文件永远属于你 / Your files stay yours」");
  }
  for (const demoPage of ["demo.md", "en/demo.md"]) {
    const text = readFileSync(join(siteRoot, demoPage), "utf8");
    if (!text.includes("layout: talc-wide")) {
      fail("布局", `${demoPage} 需使用 talc-wide 布局，保持与主页相同的 1240px 版心宽度`);
    }
  }
  const requiredEnglish = [
    "en/index.md",
    "en/demo.md",
    "en/download.md",
    "en/guide/index.md",
    "en/guide/workspace.md",
    "en/guide/keyboard.md",
    "en/guide/faq.md",
    "en/modes/blog.md",
    "en/modes/notes.md",
    "en/modes/simple.md",
    "en/modes/views.md",
    "en/features/editing.md",
    "en/features/blocks.md",
    "en/features/site.md",
    "en/features/git.md",
    "en/features/export.md",
    "en/features/settings.md",
  ];
  for (const rel of requiredEnglish) {
    if (!existsSync(join(siteRoot, rel))) fail("英文站", `缺少英文页面 ${rel}`);
  }
  const embedVue = existsSync(componentPath) ? readFileSync(componentPath, "utf8") : "";
  if (!embedVue.includes("en-US") || !embedVue.includes("lang=")) {
    fail("英文站", "DemoEmbed.vue 需把语言参数 lang 传给内嵌应用（en-US / zh-CN）");
  }

  // 4) 官方花体字标与无背景晶体图标。
  if (!existsSync(join(siteRoot, "public/brand/wordmark.svg"))) {
    fail("品牌", "缺少官方花体字资源 public/brand/wordmark.svg");
  }
  const layoutVue = join(siteThemeDir, "Layout.vue");
  if (!existsSync(layoutVue) || !readFileSync(layoutVue, "utf8").includes("BrandWordmark")) {
    fail("品牌", "标题栏 Layout.vue 需使用花体字 BrandWordmark");
  }
  const markVue = readFileSync(join(siteThemeDir, "components/BrandMark.vue"), "utf8");
  if (!markVue.includes('viewBox="0 0 24 24"')) {
    fail("品牌", "BrandMark.vue 应使用无背景晶体 SVG（viewBox 0 0 24 24）");
  }
  notes.push(
    `官网：标语 / 唯一光晕 / 花体字标 / ${requiredEnglish.length} 个英文页面与内嵌语言参数校验完成`,
  );
}

function parseFrontAliases(text) {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "";
  const out = new Set();
  const inline = /aliases:\s*\[([^\]]*)\]/.exec(fm);
  if (inline) {
    for (const item of inline[1].split(",")) {
      const value = item.trim().replace(/^['"]|['"]$/g, "");
      if (value) out.add(value);
    }
  }
  const block = /aliases:\s*\r?\n((?:[ \t]*-[ \t]*[^\n]*\n?)+)/.exec(fm);
  if (block) {
    for (const line of block[1].split("\n")) {
      const m = /^[ \t]*-[ \t]*(.+)$/.exec(line);
      if (m) out.add(m[1].trim().replace(/^['"]|['"]$/g, ""));
    }
  }
  return out;
}

// 刻意保留的未解析链接：用于在演示图谱中展示「未解析链接」筛选与节点的真实外观。
const INTENTIONAL_UNRESOLVED = new Map([["城市/夜间灯光数据", "用于演示图谱未解析节点与待写选题"]]);

function checkDemoContent() {
  const noteFiles = walk("src/demo/content/notes").filter((f) => f.endsWith(".md"));
  const paths = new Set();
  const byStem = new Map();
  const byAlias = new Map();
  const texts = new Map();

  for (const file of noteFiles) {
    const rel = file.replace(/^src\/demo\/content\/notes\//, "").replace(/\.md$/, "");
    paths.add(rel);
    const stem = rel.split("/").pop();
    if (!byStem.has(stem)) byStem.set(stem, rel);
    texts.set(rel, read(file));
    for (const alias of parseFrontAliases(read(file)))
      if (!byAlias.has(alias)) byAlias.set(alias, rel);
  }

  let resolvedLinks = 0;
  for (const file of noteFiles) {
    const rel = file.replace(/^src\/demo\/content\/notes\//, "");
    const text = read(file);
    for (const match of text.matchAll(/\[\[([^\]]+)\]\]/g)) {
      const inner = (match[1] ?? "").split("|")[0].trim();
      const hashIndex = inner.indexOf("#");
      const rawTarget = (hashIndex >= 0 ? inner.slice(0, hashIndex) : inner)
        .trim()
        .replace(/\.md$/, "");
      const frag = hashIndex >= 0 ? inner.slice(hashIndex + 1).trim() : "";

      if (frag.startsWith("^") || frag.length > 0) {
        const targetRel = !rawTarget
          ? rel.replace(/\.md$/, "")
          : paths.has(rawTarget)
            ? rawTarget
            : (byStem.get(rawTarget) ?? byAlias.get(rawTarget) ?? null);
        if (targetRel && texts.has(targetRel)) {
          const targetText = texts.get(targetRel);
          if (frag.startsWith("^") && !targetText.includes(frag)) {
            fail("内容", `${rel} 中 [[${inner}]] 的块引用在目标笔记里不存在`);
          } else if (frag && !frag.startsWith("^")) {
            const found = targetText
              .split(/\r?\n/)
              .some((line) => line.startsWith("#") && line.replace(/^#+\s*/, "").trim() === frag);
            if (!found) fail("内容", `${rel} 中 [[${inner}]] 指向的小节标题在目标笔记里不存在`);
          } else {
            resolvedLinks += 1;
            continue;
          }
          resolvedLinks += 1;
          continue;
        }
      }

      const resolved =
        rawTarget === "" || paths.has(rawTarget) || byStem.has(rawTarget) || byAlias.has(rawTarget);
      if (!resolved && !INTENTIONAL_UNRESOLVED.has(rawTarget)) {
        fail(
          "内容",
          `${rel} 含无法解析的双链 [[${inner}]]（如为刻意保留的未解析示例，请加入 INTENTIONAL_UNRESOLVED）`,
        );
      } else if (resolved) {
        resolvedLinks += 1;
      }
    }
  }

  // 图片资源引用完整性（草稿里的缺图是发布前检查演示的刻意夹具，列明白名单）
  const INTENTIONAL_MISSING_ASSETS = new Map([
    ["images/lane-survey.png", "发布前检查：草稿缺图告警演示"],
  ]);
  const assetFiles = walk("src/demo/content/assets").map((f) => basename(f));
  for (const file of walk("src/demo/content").filter((f) => f.endsWith(".md"))) {
    const text = read(file);
    for (const match of text.matchAll(/\]\(\/?(?:images|static\/images)\/([^)\s]+)\)/g)) {
      const ref = `images/${match[1]}`;
      if (!assetFiles.includes(match[1]) && !INTENTIONAL_MISSING_ASSETS.has(ref)) {
        fail("内容", `${file} 引用了不存在的图片资产 ${ref}`);
      }
    }
    for (const match of text.matchAll(/!\[\[([^\]|]+\.svg)\]\]/g)) {
      const name = match[1].split("/").pop();
      if (!assetFiles.includes(name))
        fail("内容", `${file} 嵌入的附件 ![[${match[1]}]] 在 src/demo/content/assets/ 中不存在`);
    }
  }

  // blogData.ts 种子列表与磁盘 Markdown 通过 import 变量一一对应
  const blogMdFiles = walk("src/demo/content/blog").filter((f) => f.endsWith(".md"));
  const blogDataSource = read("src/demo/blogData.ts");
  const importVars = new Map();
  for (const m of blogDataSource.matchAll(
    /import\s+(\w+)\s+from\s+"\.\/(content\/blog\/[^"]+\.md)\?raw"/g,
  )) {
    importVars.set(m[1], `src/demo/${m[2]}`);
  }
  const seededVars = new Set();
  const seededVfsPaths = new Set();
  for (const m of blogDataSource.matchAll(/\["(content\/[^"]+\.md)"\s*,\s*(\w+)/g)) {
    seededVfsPaths.add(m[1]);
    seededVars.add(m[2]);
    const disk = importVars.get(m[2]);
    if (!disk) fail("内容", `blogData.ts 种子列表的 ${m[2]} 没有对应的 content/blog/*.md?raw 导入`);
  }
  for (const diskFile of blogMdFiles) {
    const found = [...importVars.entries()].some(
      ([varName, diskPath]) => diskPath === diskFile && seededVars.has(varName),
    );
    if (!found) {
      fail(
        "内容",
        `${diskFile} 未在 blogData.ts 的 seedBlogVfs 列表中登记（或未 import），界面文章库会漏掉它`,
      );
    }
  }

  // 初始会话与 openDemoWorkspace 打开的文件路径必须存在
  for (const sourceFile of ["src/demo/openDemo.ts", "src/demo/seedSessions.ts"]) {
    const source = read(sourceFile);
    for (const match of source.matchAll(/"(content\/[^"\n]+\.md)"/g)) {
      const rel = match[1].replace(/^content\//, "");
      const candidates = [`src/demo/content/blog/${rel}`, `src/demo/content/blog/${match[1]}`];
      if (!candidates.some((candidate) => existsSync(join(ROOT, candidate)))) {
        fail("内容", `${sourceFile} 引用了不存在的演示文件 ${match[1]}`);
      }
    }
    for (const match of source.matchAll(/"([^"\n]+\.md)"/g)) {
      const rel = match[1];
      if (rel.startsWith("content/")) continue;
      const candidates = [`src/demo/content/notes/${rel}`, `src/demo/content/simple/${rel}`];
      if (!candidates.some((candidate) => existsSync(join(ROOT, candidate)))) {
        fail("内容", `${sourceFile} 引用了不存在的演示笔记/单文件 ${rel}`);
      }
    }
  }

  if (!INTENTIONAL_UNRESOLVED.has("城市/夜间灯光数据")) {
    fail("内容", "INTENTIONAL_UNRESOLVED 白名单异常");
  }
  notes.push(
    `内容：${noteFiles.length} 篇笔记、约 ${resolvedLinks} 条双链与图片/会话路径引用校验完成`,
  );
}

checkIpcContract();
checkWebsiteBridgeAndTokens();
checkDemoContent();

/** 官网内嵌演示走公网冷启动：这几条静态约束防止把重依赖重新挂回首屏。 */
function checkDemoBootBudget() {
  const section = "性能";
  const exportMock = read("src/demo/exportMock.ts");
  if (/from\s+"highlight\.js"/.test(exportMock)) {
    fail(
      section,
      "src/demo/exportMock.ts 不得整包引入 highlight.js（194 种语言约 1.4MB），应改用 ../preview/hljs",
    );
  }
  if (!/from\s+"\.\.\/preview\/hljs"/.test(exportMock)) {
    fail(section, "src/demo/exportMock.ts 应复用 ../preview/hljs 的常用语言注册表");
  }
  const exportAssets = read("src/app/export/assets.ts");
  if (
    /^import\s+\{[^}]*renderMermaidStatic[^}]*\}\s+from\s+"\.\.\/\.\.\/ext\/mermaid"/m.test(
      exportAssets,
    )
  ) {
    fail(
      section,
      "src/app/export/assets.ts 不得静态引入 ext/mermaid：会把 Mermaid 整包经共享模块拉进编辑器首屏，应改为导出时动态 import",
    );
  }
  const mermaidSource = read("src/ext/mermaid.ts");
  const dagreCount = (mermaidSource.match(/layout:\s*"dagre"/g) ?? []).length;
  if (dagreCount < 2) {
    fail(
      section,
      'src/ext/mermaid.ts 的预览与导出配置都要显式 layout: "dagre"（Mermaid 12 默认 elk 会动态加载约 1.5MB elkjs）',
    );
  }
  const preload = read("src/app/preload.ts");
  const prewarm = read("src/ext/prewarm.ts");
  if (!preload.includes("__TALC_BROWSER_DEMO__") || !prewarm.includes("__TALC_BROWSER_DEMO__")) {
    fail(
      section,
      "浏览器演示应跳过首屏后的全量预取与扩展块预热（preload.ts / prewarm.ts 需检查 __TALC_BROWSER_DEMO__）",
    );
  }
  if (!read("src/demo/index.ts").includes("__TALC_BROWSER_DEMO__")) {
    fail(section, "src/demo/index.ts 需在 installBrowserDemo 中设置 window.__TALC_BROWSER_DEMO__");
  }
  const viteConfig = read("vite.config.ts");
  if (!viteConfig.includes("experimentalMinChunkSize") || !viteConfig.includes("TALC_DEMO_BASE")) {
    fail(section, "vite.config.ts 的内嵌演示构建应启用 experimentalMinChunkSize 合并碎片 chunk");
  }
  notes.push(
    "性能：演示首屏静态约束（按需 Mermaid / 常用语言 highlight.js / 演示模式跳过预取预热 / 碎片 chunk 合并）校验完成",
  );
}

checkDemoBootBudget();

if (problems.length > 0) {
  console.error(`Demo 一致性检查失败（${problems.length} 项）：`);
  for (const item of problems) console.error(`  ✗ ${item}`);
  process.exit(1);
}
console.log("Demo 一致性静态检查通过：");
for (const item of notes) console.log(`  ✓ ${item}`);
