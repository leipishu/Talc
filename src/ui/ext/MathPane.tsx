import { For, createEffect } from "solid-js";
import { t, type MessageKey } from "../../i18n";

const TEMPLATES: { label: MessageKey; tex: string }[] = [
  { label: "ext.math.frac", tex: "\\frac{a}{b}" },
  { label: "ext.math.sqrt", tex: "\\sqrt{x}" },
  { label: "ext.math.sum", tex: "\\sum_{i=1}^{n} a_i" },
  { label: "ext.math.integral", tex: "\\int_{a}^{b} f(x)\\,dx" },
  { label: "ext.math.matrix", tex: "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}" },
  { label: "ext.math.cases", tex: "\\begin{cases} x, & x>0 \\\\ 0, & x\\le 0 \\end{cases}" },
  { label: "ext.math.vector", tex: "\\vec{v} = (x, y)" },
];

const SYMBOLS = [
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

/** 插到光标处；没有光标（还没聚焦过）就追加到末尾。 */
function insertSnippet(
  area: HTMLTextAreaElement | undefined,
  value: string,
  onInput: (next: string) => void,
  snippet: string,
): void {
  if (!area) {
    onInput(`${value}${snippet}`);
    return;
  }
  const start = area.selectionStart;
  const end = area.selectionEnd;
  onInput(`${value.slice(0, start)}${snippet}${value.slice(end)}`);
  const caret = start + snippet.length;
  queueMicrotask(() => {
    area.focus();
    area.setSelectionRange(caret, caret);
  });
}

/** 预览走 KaTeX，按需加载：第一次打开公式弹窗才会下载它。 */
function useMathPreview(value: () => string): (el: HTMLDivElement) => void {
  let box: HTMLDivElement | undefined;
  let token = 0;

  createEffect(() => {
    const tex = value();
    const current = ++token;
    void import("../../ext/katex")
      .then(({ renderMath }) => {
        if (current !== token || !box) return;
        box.innerHTML = tex.trim()
          ? renderMath(tex, true)
          : `<span class="ext-empty">${t("ext.math.empty")}</span>`;
      })
      .catch(() => {
        if (box) box.textContent = tex;
      });
  });

  return (el) => {
    box = el;
  };
}

/** 公式编辑器：左边写 LaTeX（模板与符号都是插到光标处），右边实时预览。 */
export function MathPane(props: { value: string; onInput: (next: string) => void }) {
  let area: HTMLTextAreaElement | undefined;
  const attach = useMathPreview(() => props.value);
  const insert = (snippet: string): void =>
    insertSnippet(area, props.value, props.onInput, snippet);

  return (
    <div class="ext-math">
      <div class="ext-math__left">
        <label class="ext-label">{t("ext.math.source")}</label>
        <textarea
          ref={(el) => {
            area = el;
          }}
          class="ext-code ext-math__code"
          spellcheck={false}
          placeholder={"E = mc^2"}
          value={props.value}
          onInput={(event) => props.onInput(event.currentTarget.value)}
        />
        <div class="ext-chips">
          <For each={TEMPLATES}>
            {(item) => (
              <button class="ext-chip" onClick={() => insert(item.tex)}>
                {t(item.label)}
              </button>
            )}
          </For>
        </div>
        <label class="ext-label">{t("ext.math.symbols")}</label>
        <div class="ext-symbols">
          <For each={SYMBOLS}>
            {(symbol) => (
              <button class="ext-symbol" title={symbol} onClick={() => insert(`${symbol} `)}>
                {symbol.replace("\\", "")}
              </button>
            )}
          </For>
        </div>
      </div>

      <div class="ext-math__right">
        <label class="ext-label">{t("ext.math.preview")}</label>
        <div class="ext-preview ext-preview--math" ref={attach} />
      </div>
    </div>
  );
}
