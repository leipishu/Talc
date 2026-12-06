import { For, Show, createSignal } from "solid-js";
import { t } from "../../i18n";
import { MathField } from "./MathField";
import type { MathFieldElementRef } from "./mathLive";
import { loadMathMode, saveMathMode, type MathMode } from "./mathMode";
import { useMathPreview } from "./mathPreview";
import { MATH_SYMBOLS, MATH_TEMPLATES } from "./mathTools";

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

function MathTools(props: { mode: MathMode; onInsert: (snippet: string) => void }) {
  return (
    <>
      <div class="ext-chips">
        <For each={MATH_TEMPLATES}>
          {(item) => (
            <button
              class="ext-chip"
              onClick={() => props.onInsert(props.mode === "visual" ? item.visual : item.source)}
            >
              {t(item.label)}
            </button>
          )}
        </For>
      </div>
      <label class="ext-label">{t("ext.math.symbols")}</label>
      <div class="ext-symbols">
        <For each={MATH_SYMBOLS}>
          {(symbol) => (
            <button class="ext-symbol" title={symbol} onClick={() => props.onInsert(`${symbol} `)}>
              {symbol.replace("\\", "")}
            </button>
          )}
        </For>
      </div>
    </>
  );
}

function MathVisual(props: {
  value: string;
  onInput: (next: string) => void;
  onField: (field: MathFieldElementRef | null) => void;
  onInsert: (snippet: string) => void;
}) {
  return (
    <div class="ext-math__visual">
      <MathField
        value={props.value}
        onInput={props.onInput}
        onField={props.onField}
        label={t("ext.math.source")}
      />
      <MathTools mode="visual" onInsert={props.onInsert} />
    </div>
  );
}

function MathSource(props: {
  value: string;
  onInput: (next: string) => void;
  onArea: (el: HTMLTextAreaElement) => void;
  onInsert: (snippet: string) => void;
}) {
  const attach = useMathPreview(() => props.value);
  return (
    <div class="ext-math__source">
      <div class="ext-math__left">
        <label class="ext-label">{t("ext.math.source")}</label>
        <textarea
          ref={props.onArea}
          class="ext-code ext-math__code"
          spellcheck={false}
          placeholder={"E = mc^2"}
          value={props.value}
          onInput={(event) => props.onInput(event.currentTarget.value)}
        />
        <MathTools mode="source" onInsert={props.onInsert} />
      </div>
      <div class="ext-math__right">
        <label class="ext-label">{t("ext.math.preview")}</label>
        <div class="ext-preview ext-preview--math" ref={attach} />
      </div>
    </div>
  );
}

/** 公式编辑器：所见即所得（像计算器一样敲）与 LaTeX 源码双模式。
 *  两种模式共用同一份 LaTeX，切换不丢内容；模板与符号按当前模式插入。 */
export function MathPane(props: { value: string; onInput: (next: string) => void }) {
  const [mode, setMode] = createSignal<MathMode>(loadMathMode());
  let area: HTMLTextAreaElement | undefined;
  let field: MathFieldElementRef | null = null;

  const pick = (next: MathMode): void => {
    setMode(next);
    saveMathMode(next);
  };

  const insert = (snippet: string): void => {
    if (mode() === "visual" && field) {
      field.insert(snippet);
      field.focus();
      return;
    }
    insertSnippet(area, props.value, props.onInput, snippet);
  };

  return (
    <div class="ext-math">
      <div class="ext-math__bar">
        <div class="ext-math__modes">
          <button classList={{ "is-on": mode() === "visual" }} onClick={() => pick("visual")}>
            {t("ext.math.visual")}
          </button>
          <button classList={{ "is-on": mode() === "source" }} onClick={() => pick("source")}>
            {t("ext.math.source")}
          </button>
        </div>
        <span class="ext-math__hint">{t("ext.math.visualHint")}</span>
      </div>

      <Show
        when={mode() === "visual"}
        fallback={
          <MathSource
            value={props.value}
            onInput={props.onInput}
            onArea={(el) => {
              area = el;
            }}
            onInsert={insert}
          />
        }
      >
        <MathVisual
          value={props.value}
          onInput={props.onInput}
          onField={(el) => {
            field = el;
          }}
          onInsert={insert}
        />
      </Show>
    </div>
  );
}
