import { For, Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { emitFlowchart, parseFlowchart, type Flowchart } from "../../ext/flowchart";
import { diagramKind, specFor, type MermaidModel, type MermaidSpec } from "../../ext/diagrams";
import { MermaidBuilder } from "./mermaid/MermaidBuilder";
import { t, type MessageKey } from "../../i18n";
import { FlowBuilder } from "./FlowBuilder";
import { loadPaneMode, savePaneMode, type PaneMode } from "./paneMode";
import { settings, theme } from "../../app/settings";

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
    // 主题 / 强调色变了要重新渲染：SVG 里的颜色是渲染时写死的
    const themeSig = `${theme()}|${settings().appearance.accent}`;
    const current = ++token;
    const target = box;
    if (!target) return;
    target.dataset.mermaidTheme = themeSig;
    if (!code) {
      target.innerHTML = `<span class="ext-empty">${t("ext.mermaid.empty")}</span>`;
      return;
    }
    const timer = window.setTimeout(() => {
      void import("../../ext/mermaid")
        .then(({ fitMermaid, renderMermaid }) =>
          renderMermaid(code).then((svg) => ({ svg, fitMermaid })),
        )
        .then(({ svg, fitMermaid }) => {
          if (current !== token || !target) return;
          target.innerHTML = svg;
          fitMermaid(target);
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

/** Mermaid 编辑器：可视化（流程图结构化表单）与源码双模式，预览始终在右侧。
 *  源码入口是常驻的——不用先"进到某个模式"才能改源码。 */
function VisualBody(props: {
  chart: Flowchart | null;
  spec: MermaidSpec | null;
  model: MermaidModel | null;
  onFlow: (next: Flowchart) => void;
  onModel: (next: MermaidModel) => void;
}) {
  return (
    <Show
      when={props.chart}
      fallback={
        <Show when={props.spec}>
          {(spec) => (
            <Show
              when={props.model}
              fallback={<p class="ext-note">{t("ext.mermaid.visualHint")}</p>}
            >
              {(model) => <MermaidBuilder spec={spec()} model={model()} onChange={props.onModel} />}
            </Show>
          )}
        </Show>
      }
    >
      {(flow) => <FlowBuilder chart={flow()} onChange={props.onFlow} />}
    </Show>
  );
}

function SourceBody(props: { value: string; onInput: (next: string) => void }) {
  return (
    <textarea
      class="ext-code ext-mermaid__code"
      spellcheck={false}
      value={props.value}
      onInput={(event) => props.onInput(event.currentTarget.value)}
    />
  );
}

function ModeBar(props: { mode: PaneMode; onPick: (mode: PaneMode) => void }) {
  return (
    <div class="ext-math__modes">
      <button
        classList={{ "is-on": props.mode === "visual" }}
        onClick={() => props.onPick("visual")}
      >
        {t("ext.mermaid.visual")}
      </button>
      <button
        classList={{ "is-on": props.mode === "source" }}
        onClick={() => props.onPick("source")}
      >
        {t("ext.mermaid.sourceMode")}
      </button>
    </div>
  );
}

export function MermaidPane(props: {
  value: string;
  onInput: (next: string) => void;
  initial?: PaneMode;
}) {
  const attach = useMermaidPreview(() => props.value);
  const [mode, setMode] = createSignal<PaneMode>(props.initial ?? loadPaneMode("mermaid"));
  const chart = createMemo(() => parseFlowchart(props.value));
  const spec = createMemo(() => specFor(diagramKind(props.value)));
  const model = createMemo(() => spec()?.parse(props.value) ?? null);
  const change = (next: Flowchart): void => props.onInput(emitFlowchart(next));
  const changeModel = (next: MermaidModel): void => {
    const current = spec();
    if (current) props.onInput(current.emit(next));
  };

  const pick = (next: PaneMode): void => {
    setMode(next);
    savePaneMode("mermaid", next);
  };

  return (
    <div class="ext-mermaid">
      <div class="ext-mermaid__bar">
        <ModeBar mode={mode()} onPick={pick} />
        <span class="ext-math__hint">{t("ext.mermaid.hint")}</span>
      </div>

      <div class="ext-mermaid__body">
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

          <Show
            when={mode() === "visual"}
            fallback={<SourceBody value={props.value} onInput={props.onInput} />}
          >
            <VisualBody
              chart={chart()}
              spec={spec()}
              model={model()}
              onFlow={change}
              onModel={changeModel}
            />
          </Show>
        </div>

        <div class="ext-mermaid__right">
          <label class="ext-label">{t("ext.mermaid.preview")}</label>
          <div class="ext-preview" ref={attach} />
        </div>
      </div>
    </div>
  );
}
