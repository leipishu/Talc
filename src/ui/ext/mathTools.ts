import type { MessageKey } from "../../i18n";

/** 公式模板。两种编辑器用不同的写法：
 *  - 所见即所得用 `#@` / `#?` 标记空槽，插入后光标落在第一个槽里，Tab 跳到下一个；
 *  - 源码模式写可读的占位字母，用户接着改。
 *  分成两份而不是做转换：转换规则一旦出错，写进文档的就是坏 LaTeX。 */
export interface MathTemplate {
  label: MessageKey;
  visual: string;
  source: string;
}

export const MATH_TEMPLATES: MathTemplate[] = [
  { label: "ext.math.frac", visual: "\\frac{#@}{#?}", source: "\\frac{a}{b}" },
  { label: "ext.math.sqrt", visual: "\\sqrt{#@}", source: "\\sqrt{x}" },
  {
    label: "ext.math.sum",
    visual: "\\sum_{i=1}^{n} #@",
    source: "\\sum_{i=1}^{n} a_i",
  },
  {
    label: "ext.math.integral",
    visual: "\\int_{a}^{b} #@\\,dx",
    source: "\\int_{a}^{b} f(x)\\,dx",
  },
  {
    label: "ext.math.matrix",
    visual: "\\begin{pmatrix} #@ & #? \\\\ & \\end{pmatrix}",
    source: "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}",
  },
  {
    label: "ext.math.cases",
    visual: "\\begin{cases} #@, & x>0 \\\\ 0, & x\\le 0 \\end{cases}",
    source: "\\begin{cases} x, & x>0 \\\\ 0, & x\\le 0 \\end{cases}",
  },
  { label: "ext.math.vector", visual: "\\vec{#@}", source: "\\vec{v} = (x, y)" },
];

export const MATH_SYMBOLS = [
  "\\alpha",
  "\\beta",
  "\\gamma",
  "\\pi",
  "\\theta",
  "\\lambda",
  "\\sum",
  "\\prod",
  "\\int",
  "\\infty",
  "\\partial",
  "\\nabla",
  "\\le",
  "\\ge",
  "\\ne",
  "\\approx",
  "\\times",
  "\\cdot",
  "\\pm",
  "\\rightarrow",
  "\\Rightarrow",
  "\\in",
  "\\forall",
  "\\exists",
];
