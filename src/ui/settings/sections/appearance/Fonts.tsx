import { Show, createSignal } from "solid-js";
import {
  CODE_FONTS,
  UI_FONTS,
  settings,
  updateSettings,
  type FontSettings,
} from "../../../../app/settings";
import { t, type MessageKey } from "../../../../i18n";
import { Select } from "../../../Select";
import { Button } from "../../../kit/core/Button";
import { Field } from "../../../kit/core/Field";
import { Input } from "../../../kit/core/Input";
import { Section } from "../../controls";

const CUSTOM = "__custom__";
const DEFAULT = "__default__";

interface FontRowProps {
  label: string;
  value: string;
  presets: { label: string; value: string }[];
  onPick: (value: string) => void;
}

function FontRow(props: FontRowProps) {
  const [custom, setCustom] = createSignal(false);
  const matched = (): boolean => props.presets.some((preset) => preset.value === props.value);
  const isCustom = (): boolean => custom() || !matched();

  const options = () => [
    ...props.presets.map((preset) => ({
      id: preset.value === "" ? DEFAULT : preset.value,
      label: t(preset.label as MessageKey),
    })),
    { id: CUSTOM, label: t("settings.fontCustomOption") },
  ];

  const pick = (id: string): void => {
    if (id === CUSTOM) {
      setCustom(true);
      if (!props.value || matched()) props.onPick(props.presets[1]?.value ?? props.value);
      return;
    }
    setCustom(false);
    props.onPick(id === DEFAULT ? "" : id);
  };

  const reset = (): void => {
    setCustom(false);
    props.onPick("");
  };

  return (
    <Field label={props.label} hint={t("settings.fontHint")} stack>
      <div class="toolbar-size">
        <Select
          class="sheet__input"
          label={props.label}
          value={isCustom() ? CUSTOM : props.value === "" ? DEFAULT : props.value}
          options={options()}
          onChange={pick}
        />
        <Button size="sm" onClick={reset}>
          {t("settings.fontReset")}
        </Button>
      </div>
      <Show when={isCustom()}>
        <Input
          class="sheet__input"
          value={props.value}
          placeholder={t("settings.fontCustomOption")}
          onChange={props.onPick}
        />
      </Show>
    </Field>
  );
}

/** 字体：预设走统一下拉框，自定义值由输入框编辑；空串就是 CSS 默认值。 */
export function FontsSection() {
  const fonts = (): FontSettings => settings().appearance.fonts;

  return (
    <Section title={t("settings.section.font")}>
      <FontRow
        label={t("settings.fontUi")}
        value={fonts().ui}
        presets={UI_FONTS}
        onPick={(value) => updateSettings({ appearance: { fonts: { ...fonts(), ui: value } } })}
      />
      <FontRow
        label={t("settings.fontCode")}
        value={fonts().code}
        presets={CODE_FONTS}
        onPick={(value) => updateSettings({ appearance: { fonts: { ...fonts(), code: value } } })}
      />
    </Section>
  );
}
