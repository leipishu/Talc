import { For, Show } from "solid-js";
import { SCENE_COLORS, type SceneTool } from "../../ext/scene";
import { t, type MessageKey } from "../../i18n";
import { marqueeStyle, useCanvas } from "./canvasModel";
import type { CanvasApi } from "./canvasTypes";

const TOOLS: { id: SceneTool; label: MessageKey }[] = [
  { id: "select", label: "ext.canvas.select" },
  { id: "rect", label: "ext.canvas.rect" },
  { id: "ellipse", label: "ext.canvas.ellipse" },
  { id: "arrow", label: "ext.canvas.arrow" },
  { id: "text", label: "ext.canvas.text" },
];

function CanvasTools(props: { canvas: CanvasApi }) {
  return (
    <>
      <For each={TOOLS}>
        {(item) => (
          <button
            class="ext-tool"
            classList={{ "is-on": props.canvas.tool() === item.id }}
            title={t(item.label)}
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
    </>
  );
}

function IconButton(props: {
  label: string;
  glyph: string;
  disabled?: boolean;
  active?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      class="ext-tool ext-tool--icon"
      classList={{ "is-on": props.active === true }}
      title={props.label}
      disabled={props.disabled}
      onClick={props.onPress}
    >
      {props.glyph}
    </button>
  );
}

function CanvasOps(props: { canvas: CanvasApi }) {
  const none = () => props.canvas.selected().length === 0;
  return (
    <>
      <IconButton
        label={t("ext.canvas.undo")}
        glyph="↶"
        disabled={!props.canvas.canUndo()}
        onPress={props.canvas.undo}
      />
      <IconButton
        label={t("ext.canvas.redo")}
        glyph="↷"
        disabled={!props.canvas.canRedo()}
        onPress={props.canvas.redo}
      />
      <IconButton
        label={t("ext.canvas.duplicate")}
        glyph="⧉"
        disabled={none()}
        onPress={props.canvas.duplicate}
      />
      <IconButton
        label={t("ext.canvas.front")}
        glyph="↑"
        disabled={none()}
        onPress={props.canvas.bringFront}
      />
      <IconButton
        label={t("ext.canvas.back")}
        glyph="↓"
        disabled={none()}
        onPress={props.canvas.sendBack}
      />
      <IconButton
        label={t("ext.canvas.snap")}
        glyph="⊞"
        active={props.canvas.snap()}
        onPress={props.canvas.toggleSnap}
      />
      <span class="ext-canvas__sep" />
      <button class="ext-tool" disabled={none()} onClick={props.canvas.remove}>
        {t("ext.canvas.delete")}
      </button>
      <button class="ext-tool" onClick={props.canvas.clear}>
        {t("ext.canvas.clear")}
      </button>
    </>
  );
}

function CanvasStage(props: { canvas: CanvasApi }) {
  return (
    <div class="ext-canvas__stage">
      <div class="ext-canvas__frame">
        <div
          class="ext-canvas__board"
          data-tool={props.canvas.tool()}
          tabIndex={0}
          ref={props.canvas.attachBoard}
          onPointerDown={props.canvas.onDown}
          onPointerMove={props.canvas.onMove}
          onPointerUp={props.canvas.onUp}
          onPointerCancel={props.canvas.onUp}
          onKeyDown={props.canvas.onKeyDown}
        />
        <Show when={props.canvas.marquee()}>
          {(rect) => (
            <div class="ext-canvas__marquee" style={marqueeStyle(rect(), props.canvas.scene())} />
          )}
        </Show>
        <Show when={props.canvas.scene().elements.length === 0}>
          <p class="ext-canvas__empty">{t("ext.canvas.hint")}</p>
        </Show>
      </div>
    </div>
  );
}

function CanvasInspector(props: { canvas: CanvasApi }) {
  const count = () => props.canvas.selected().length;
  return (
    <Show when={count() > 0}>
      <div class="ext-canvas__inspector">
        <Show
          when={props.canvas.selectedEl()}
          fallback={<span>{t("ext.canvas.selected", { n: count() })}</span>}
        >
          {(item) => (
            <>
              <span>{t("ext.canvas.label")}</span>
              <input
                class="ext-input"
                ref={props.canvas.attachLabel}
                value={item().text ?? ""}
                onInput={(event) => props.canvas.setLabel(event.currentTarget.value)}
              />
            </>
          )}
        </Show>
      </div>
    </Show>
  );
}

/** 白板：工具条 + 画布 + 属性条。
 *  选择、多选、缩放、拉框、撤销、层级、吸附都在 `canvasPointer` / `canvasActions` 里。 */
export function CanvasPane(props: { value: string; onInput: (next: string) => void }) {
  const canvas = useCanvas(props);
  return (
    <div class="ext-canvas">
      <div class="ext-canvas__bar">
        <CanvasTools canvas={canvas} />
        <span class="ext-canvas__sep" />
        <CanvasOps canvas={canvas} />
      </div>
      <CanvasStage canvas={canvas} />
      <CanvasInspector canvas={canvas} />
    </div>
  );
}
