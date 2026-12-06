import { For, Show } from "solid-js";
import { SCENE_COLORS, type SceneElement, type SceneTool } from "../../ext/scene";
import { t, type MessageKey } from "../../i18n";
import { useCanvas, type CanvasApi } from "./canvasModel";

const TOOLS: { id: SceneTool; label: MessageKey }[] = [
  { id: "select", label: "ext.canvas.select" },
  { id: "rect", label: "ext.canvas.rect" },
  { id: "ellipse", label: "ext.canvas.ellipse" },
  { id: "arrow", label: "ext.canvas.arrow" },
  { id: "text", label: "ext.canvas.text" },
];

function CanvasBar(props: { canvas: CanvasApi }) {
  return (
    <div class="ext-canvas__bar">
      <For each={TOOLS}>
        {(item) => (
          <button
            class="ext-tool"
            classList={{ "is-on": props.canvas.tool() === item.id }}
            onClick={() => props.canvas.setTool(item.id)}
          >
            {t(item.label)}
          </button>
        )}
      </For>
      <span class="ext-canvas__sep" />
      <For each={SCENE_COLORS}>
        {(name) => (
          <button
            class="ext-swatch"
            classList={{ "is-on": props.canvas.color() === name }}
            data-color={name}
            title={name}
            onClick={() => props.canvas.pickColor(name)}
          />
        )}
      </For>
      <span class="ext-canvas__sep" />
      <button class="ext-tool" disabled={props.canvas.selected() < 0} onClick={props.canvas.remove}>
        {t("ext.canvas.delete")}
      </button>
      <button class="ext-tool" onClick={props.canvas.clear}>
        {t("ext.canvas.clear")}
      </button>
    </div>
  );
}

function CanvasStage(props: { canvas: CanvasApi }) {
  return (
    <div class="ext-canvas__stage">
      <div
        class="ext-canvas__board"
        ref={props.canvas.attachBoard}
        onPointerDown={props.canvas.onDown}
        onPointerMove={props.canvas.onMove}
        onPointerUp={props.canvas.onUp}
        onPointerCancel={props.canvas.onUp}
      />
      <Show when={props.canvas.scene().elements.length === 0}>
        <p class="ext-canvas__empty">{t("ext.canvas.hint")}</p>
      </Show>
    </div>
  );
}

function CanvasInspector(props: { canvas: CanvasApi; el: SceneElement }) {
  return (
    <div class="ext-canvas__inspector">
      <span>{t("ext.canvas.label")}</span>
      <input
        class="ext-input"
        ref={props.canvas.attachLabel}
        value={props.el.text ?? ""}
        onInput={(event) => props.canvas.setLabel(event.currentTarget.value)}
      />
    </div>
  );
}

/** 白板：工具条 + 画布 + 属性条。拖动即改模型，模型一改就写回 JSON 文本。 */
export function CanvasPane(props: { value: string; onInput: (next: string) => void }) {
  const canvas = useCanvas(props);
  return (
    <div class="ext-canvas">
      <CanvasBar canvas={canvas} />
      <CanvasStage canvas={canvas} />
      <Show when={canvas.selectedEl()}>
        {(el) => <CanvasInspector canvas={canvas} el={el()} />}
      </Show>
    </div>
  );
}
