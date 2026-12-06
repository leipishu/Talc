import { For, createSignal, onMount } from "solid-js";
import { t } from "../../i18n";
import { MATH_SYMBOL_GROUPS } from "./mathTools";

/** 符号面板：按类型分页，按钮里是 KaTeX 渲染结果而不是 LaTeX 命令。
 *  KaTeX 按需加载；加载完成前退回命令文本，不会出现空白按钮。 */
export function SymbolPalette(props: { onInsert: (snippet: string) => void }) {
  const [group, setGroup] = createSignal(MATH_SYMBOL_GROUPS[0]?.id ?? "greek");
  const [render, setRender] = createSignal<((tex: string) => string) | null>(null);

  onMount(() => {
    void import("../../ext/katex").then(({ renderMath }) => {
      setRender(() => (tex: string) => renderMath(tex, false));
    });
  });

  const current = () =>
    MATH_SYMBOL_GROUPS.find((item) => item.id === group()) ?? MATH_SYMBOL_GROUPS[0];

  return (
    <div class="ext-symbols">
      <div class="ext-symbols__tabs">
        <For each={MATH_SYMBOL_GROUPS}>
          {(item) => (
            <button classList={{ "is-on": group() === item.id }} onClick={() => setGroup(item.id)}>
              {t(item.label)}
            </button>
          )}
        </For>
      </div>
      <div class="ext-symbols__grid">
        <For each={current()?.symbols ?? []}>
          {(symbol) => (
            <button
              class="ext-symbol ext-symbol--glyph"
              title={symbol}
              onClick={() => props.onInsert(`${symbol} `)}
              innerHTML={render()?.(symbol) ?? symbol}
            />
          )}
        </For>
      </div>
    </div>
  );
}
