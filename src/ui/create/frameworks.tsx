import type { JSX } from "solid-js";
import { t } from "../../i18n";
import { AstroLogo } from "./logos/astro";
import { DocusaurusLogo } from "./logos/docusaurus";
import { HexoLogo } from "./logos/hexo";
import { HugoLogo } from "./logos/hugo";
import { VitePressLogo } from "./logos/vitepress";
import { VuePressLogo } from "./logos/vuepress";

/** 能脚手架出来的六个框架。这份表是**界面侧**的：名字、品牌色、图标与一句话
 *  说明。能不能建、建成什么样由 Rust 的 `talc_site::scaffold` 决定，两边靠
 *  `id` 对齐——加一个框架要同时改两处，`site_create` 会拒绝表里没有的 id。
 *
 *  说明文案写成 getter，不要在模块作用域里求值：这份表是模块级常量，只求值
 *  一次的话切语言之后说明会停在旧语言上（与 `modes/registry` 同一个理由）。 */

export type FrameworkId = "hugo" | "hexo" | "vitepress" | "vuepress" | "docusaurus" | "astro";

export interface Framework {
  id: FrameworkId;
  /** 品牌名，不翻译。 */
  name: string;
  /** 让识别成立的那个文件：给用户一个"建出来长什么样"的锚。 */
  marker: string;
  /** 品牌色。图标用它上色——六个图标同色就又是一排灰点。 */
  color: string;
  /** 新目录名的建议值。 */
  slug: string;
  hint: () => string;
  icon: (props: { size?: number }) => JSX.Element;
}

export const FRAMEWORKS: Framework[] = [
  {
    id: "hugo",
    name: "Hugo",
    marker: "hugo.toml",
    color: "#ff4088",
    slug: "my-blog",
    hint: () => t("create.fw.hugoHint"),
    icon: HugoLogo,
  },
  {
    id: "hexo",
    name: "Hexo",
    marker: "_config.yml",
    color: "#0e83cd",
    slug: "my-blog",
    hint: () => t("create.fw.hexoHint"),
    icon: HexoLogo,
  },
  {
    id: "vitepress",
    name: "VitePress",
    marker: ".vitepress/config.ts",
    color: "#5c73e7",
    slug: "my-docs",
    hint: () => t("create.fw.vitepressHint"),
    icon: VitePressLogo,
  },
  {
    id: "vuepress",
    name: "VuePress",
    marker: ".vuepress/config.js",
    color: "#41b883",
    slug: "my-docs",
    hint: () => t("create.fw.vuepressHint"),
    icon: VuePressLogo,
  },
  {
    id: "docusaurus",
    name: "Docusaurus",
    marker: "docusaurus.config.ts",
    color: "#3ecc5f",
    slug: "my-docs",
    hint: () => t("create.fw.docusaurusHint"),
    icon: DocusaurusLogo,
  },
  {
    id: "astro",
    name: "Astro",
    marker: "astro.config.mjs",
    color: "#ff5d01",
    slug: "my-site",
    hint: () => t("create.fw.astroHint"),
    icon: AstroLogo,
  },
];

export function frameworkOf(id: string): Framework | undefined {
  return FRAMEWORKS.find((item) => item.id === id);
}
