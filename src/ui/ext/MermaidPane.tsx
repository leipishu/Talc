import { For, Show, createEffect, createMemo, onCleanup } from "solid-js";
import { emitFlowchart, parseFlowchart, type Flowchart } from "../../ext/flowchart";
import { t, type MessageKey } from "../../i18n";
import { FlowBuilder } from "./FlowBuilder";

const TEMPLATES: { label: MessageKey; code: string }[] = [
  {
    label: "ext.mermaid.flow",
    code: "flowchart TD\n  A[开始] --> B{判断}\n  B -->|是| C[处理]\n  B -->|否| D[结束]",
  },
  {
    label: "ext.mermaid.sequence",
    code: "sequenceDiagram\n  参与者->>服务: 请求\n  服务-->>参与者: 响应",
  },
  {
    label: "ext.mermaid.class",
    code: "classDiagram\n  class Note {\n    +String title\n    +save()\n  }",
  },
  {
    label: "ext.mermaid.state",
    code: "stateDiagram-v2\n  [*] --> 草稿\n  草稿 --> 已发布\n  已发布 --> [*]",
  },
  {
    label: "ext.mermaid.gantt",
    code: "gantt\n  title 计划\n  dateFormat YYYY-MM-DD\n  section 写作\n  初稿 :a1, 2026-01-01, 7d",
  },
  { label: "ext.mermaid.pie", code: 'pie title 时间分配\n  "写作" : 60\n  "阅读" : 40' },
];

/** 预览按需加载 Mermaid 本体，并做 260ms 防抖：打字时不必每键都跑一遍布局。 */
function useMermaidPreview(value: () => string): (el: HTMLDivElement) => void {
  let box: HTMLDivElement | undefined;
  let token = 0;

  createEffect(() => {
    const code = value().trim();
    const current = ++token;
    const target = box;
    if (!target) return;
    if (!code) {
      target.innerHTML = `<span class="ext-empty">${t("ext.mermaid.empty")}</span>`;
      return;
    }
    const timer = window.setTimeout(() => {
      void import("../../ext/mermaid")
        .then(({ renderMermaid }) => renderMermaid(code))
        .then((svg) => {
          if (current === token && target) target.innerHTML = svg;
        })
        .catch(() => {
          if (current !== token || !target) return;
          target.innerHTML = `<p class="ext-error">${t("ext.mermaid.renderError")}</p>`;
        });
    }, 260);
    onCleanup(() => window.clearTimeout(timer));
  });

  return (el) => {
    box = el;
  };
}

/** Mermaid 编辑器：能结构化编辑的流程图给表单，其余类型给模板 + 源码。
 *  两边共用同一份源码，右边实时预览。 */
export function MermaidPane(props: { value: string; onInput: (next: string) => void }) {
  const attach = useMermaidPreview(() => props.value);
  const chart = createMemo(() => parseFlowchart(props.value));
  const change = (next: Flowchart): void => props.onInput(emitFlowchart(next));

  return (
    <div class="ext-mermaid">
      <div class="ext-mermaid__left">
        <div class="ext-chips">
          <For each={TEMPLATES}>
            {(item) => (
              <button class="ext-chip" onClick={() => props.onInput(item.code)}>
                {t(item.label)}
              </button>
            )}
          </For>
        </div>

        <Show when={chart()} fallback={<p class="ext-note">{t("ext.mermaid.visualHint")}</p>}>
          {(flow) => <FlowBuilder chart={flow()} onChange={change} />}
        </Show>

        <label class="ext-label">{t("ext.mermaid.source")}</label>
        <textarea
          class="ext-code ext-mermaid__code"
          spellcheck={false}
          value={props.value}
          onInput={(event) => props.onInput(event.currentTarget.value)}
        />
      </div>

      <div class="ext-mermaid__right">
        <label class="ext-label">{t("ext.mermaid.preview")}</label>
        <div class="ext-preview" ref={attach} />
      </div>
    </div>
  );
}
