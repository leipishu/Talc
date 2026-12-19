import { Show, createEffect, createSignal } from "solid-js";
import { applyAppearance } from "../../../../app/appearanceCss";
import { prepareBackground } from "../../../../app/backgroundImage";
import { settings, updateSettings, type BackgroundSettings } from "../../../../app/settings";
import { showToast } from "../../../../app/store";
import { t } from "../../../../i18n";
import { Button } from "../../../kit/core/Button";
import { Toggle } from "../../../kit/core/Toggle";
import { Row, Section } from "../../controls";

const image = () => settings().appearance.background;

function patchImage(patch: Partial<BackgroundSettings>): void {
  updateSettings({ appearance: { background: { ...image(), ...patch } } });
}

/** 拖动滑杆时只改 CSS 变量，不写 localStorage：背景图 data URL 很大，每帧落盘会卡。 */
function previewImage(patch: Partial<BackgroundSettings>): void {
  applyAppearance({ ...settings().appearance, background: { ...image(), ...patch } });
}

async function onPick(event: Event): Promise<void> {
  const input = event.currentTarget as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;

  try {
    const data = await prepareBackground(file);
    if (!data) {
      showToast(t("settings.backgroundTooLarge"));
      return;
    }
    patchImage({ data });
  } catch {
    showToast(t("settings.backgroundFailed"));
  }
}

function PreviewBanner() {
  const data = (): string => image().data;
  const hidden = (): boolean => data() !== "" && image().transparent;

  return (
    <div
      style={{
        height: "132px",
        display: "grid",
        "place-items": "center",
        overflow: "hidden",
        position: "relative",
        "border-radius": "var(--r-lg)",
        border: "1px solid var(--stroke)",
        "background-color": "var(--bg-inset)",
        "background-image": data() ? `url("${data()}")` : "none",
        "background-size": "cover",
        "background-position": "center",
      }}
    >
      <Show when={!data()}>
        <span style={{ color: "var(--text-3)", "font-size": "var(--fs-ui)" }}>
          {t("settings.backgroundEmpty")}
        </span>
      </Show>
      <Show when={hidden()}>
        <span
          style={{
            position: "absolute",
            inset: "0",
            display: "grid",
            "place-items": "center",
            background: "var(--scrim)",
            color: "var(--text-1)",
            "font-size": "var(--fs-ui)",
          }}
        >
          {t("settings.backgroundHiddenByTransparent")}
        </span>
      </Show>
    </div>
  );
}

function PickerActions() {
  let picker: HTMLInputElement | undefined;

  return (
    <div style={{ display: "flex", "justify-content": "flex-end", gap: "8px" }}>
      <Button size="sm" tone="accent" onClick={() => picker?.click()}>
        {image().data ? t("settings.backgroundReplace") : t("settings.backgroundPick")}
      </Button>
      <Button
        size="sm"
        appearance="ghost"
        tone="danger"
        disabled={!image().data}
        onClick={() => patchImage({ data: "" })}
      >
        {t("settings.backgroundRemove")}
      </Button>
      <input
        ref={(element) => (picker = element)}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(event) => void onPick(event)}
      />
    </div>
  );
}

interface SliderFieldProps {
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
  value: number;
  minLabel: string;
  maxLabel: string;
  onPreview: (value: number) => void;
  onCommit: (value: number) => void;
}

function SliderField(props: SliderFieldProps) {
  const [live, setLive] = createSignal(props.value);
  createEffect(() => setLive(props.value));

  const slide = (event: Event, commit: boolean): void => {
    const raw = Number((event.currentTarget as HTMLInputElement).value);
    if (!Number.isFinite(raw)) return;
    const value = Math.min(props.max, Math.max(props.min, Math.round(raw)));
    setLive(value);
    if (commit) props.onCommit(value);
    else props.onPreview(value);
  };

  return (
    <div style={{ display: "flex", "flex-direction": "column", gap: "8px", "min-width": "0" }}>
      <div class="ui-field__label">
        <span>{props.label}</span>
        <em>{props.hint}</em>
      </div>
      <div class="toolbar-size">
        <input
          type="range"
          class="toolbar-size__range"
          style={{ flex: "1", width: "auto" }}
          min={props.min}
          max={props.max}
          step={props.step}
          value={live()}
          onInput={(event) => slide(event, false)}
          onChange={(event) => slide(event, true)}
        />
        <input
          type="number"
          class="ui-input"
          style={{ width: "64px", "text-align": "center" }}
          min={props.min}
          max={props.max}
          step={props.step}
          value={live()}
          aria-label={props.label}
          onChange={(event) => slide(event, true)}
        />
      </div>
      <div
        style={{
          display: "flex",
          "justify-content": "space-between",
          "font-size": "var(--fs-meta)",
          color: "var(--text-3)",
        }}
      >
        <span>{props.minLabel}</span>
        <span>{props.maxLabel}</span>
      </div>
    </div>
  );
}

function TransparentRow() {
  return (
    <Row label={t("settings.transparent")} hint={t("settings.transparentHint")}>
      <div
        style={{
          display: "flex",
          "flex-direction": "column",
          "align-items": "flex-end",
          gap: "6px",
        }}
      >
        <Toggle
          on={image().transparent}
          label={t("settings.transparent")}
          onChange={(next) => patchImage({ transparent: next })}
        />
        <Show when={image().transparent}>
          <span style={{ "font-size": "var(--fs-meta)", color: "var(--modified)" }}>
            {t("settings.transparentWarning")}
          </span>
        </Show>
      </div>
    </Row>
  );
}

/** 背景：预览图 → 更换/移除 → 模糊/可见度 → 组件不透明度 → 透明背景。 */
export function BackgroundSection() {
  const percent = (value: number): number => Math.round(value * 100);

  return (
    <Section title={t("settings.section.background")}>
      <div style={{ display: "flex", "flex-direction": "column", gap: "10px" }}>
        <PreviewBanner />
        <PickerActions />
      </div>
      <div
        style={{
          display: "grid",
          "grid-template-columns": "1fr 1fr",
          gap: "16px 24px",
        }}
      >
        <SliderField
          label={t("settings.backgroundBlur")}
          hint={t("settings.backgroundBlurHint")}
          min={0}
          max={40}
          step={1}
          value={image().blur}
          minLabel="0 px"
          maxLabel="40 px"
          onPreview={(value) => previewImage({ blur: value })}
          onCommit={(value) => patchImage({ blur: value })}
        />
        <SliderField
          label={t("settings.backgroundVisibility")}
          hint={t("settings.backgroundVisibilityHint")}
          min={10}
          max={100}
          step={5}
          value={percent(image().visibility)}
          minLabel="10 %"
          maxLabel="100 %"
          onPreview={(value) => previewImage({ visibility: value / 100 })}
          onCommit={(value) => patchImage({ visibility: value / 100 })}
        />
      </div>
      <SliderField
        label={t("settings.componentOpacity")}
        hint={t("settings.componentOpacityHint")}
        min={0}
        max={100}
        step={5}
        value={percent(image().componentOpacity)}
        minLabel="0 %"
        maxLabel="100 %"
        onPreview={(value) => previewImage({ componentOpacity: value / 100 })}
        onCommit={(value) => patchImage({ componentOpacity: value / 100 })}
      />
      <TransparentRow />
    </Section>
  );
}
