import {
  settings,
  updateSettings,
  type Density,
  type Motion,
  type ScaleName,
  type SizeName,
  type WidthName,
} from "../../../../app/settings";
import { locale, setLocale, t, type Locale } from "../../../../i18n";
import { Segmented } from "../../../kit/core/Segmented";
import { Row, Section } from "../../controls";

const look = () => settings().appearance;

function sizes(): { id: SizeName; label: string }[] {
  return [
    { id: "s", label: t("settings.sizeS") },
    { id: "m", label: t("settings.sizeM") },
    { id: "l", label: t("settings.sizeL") },
  ];
}

function LanguageRow() {
  return (
    <Row label={t("settings.language")}>
      <Segmented
        value={locale()}
        options={[
          { id: "zh-CN" as const, label: t("settings.languageZh") },
          { id: "en-US" as const, label: t("settings.languageEn") },
        ]}
        onPick={(id) => void setLocale(id as Locale)}
      />
    </Row>
  );
}

function ScaleRow(props: { label: string; value: ScaleName; onPick: (id: ScaleName) => void }) {
  return (
    <Row label={props.label}>
      <Segmented value={props.value} options={sizes()} onPick={props.onPick} />
    </Row>
  );
}

function WidthRow() {
  return (
    <Row label={t("settings.width")}>
      <Segmented
        value={look().width}
        options={[
          { id: "narrow" as const, label: t("settings.widthNarrow") },
          { id: "normal" as const, label: t("settings.widthNormal") },
          { id: "wide" as const, label: t("settings.widthWide") },
        ]}
        onPick={(id) => updateSettings({ appearance: { width: id as WidthName } })}
      />
    </Row>
  );
}

function DensityRow() {
  return (
    <Row label={t("settings.density")}>
      <Segmented
        value={look().density}
        options={[
          { id: "compact" as const, label: t("settings.densityCompact") },
          { id: "standard" as const, label: t("settings.densityStandard") },
        ]}
        onPick={(id) => updateSettings({ appearance: { density: id as Density } })}
      />
    </Row>
  );
}

function MotionRow() {
  return (
    <Row label={t("settings.motion")}>
      <Segmented
        value={look().motion}
        options={[
          { id: "system" as const, label: t("settings.motionSystem") },
          { id: "full" as const, label: t("settings.motionFull") },
          { id: "reduced" as const, label: t("settings.motionReduced") },
        ]}
        onPick={(id) => updateSettings({ appearance: { motion: id as Motion } })}
      />
    </Row>
  );
}

/** 布局：语言、界面字号/圆角、正文字号/宽度、密度与动效。 */
export function LayoutSection() {
  return (
    <Section title={t("settings.section.layout")}>
      <LanguageRow />
      <ScaleRow
        label={t("settings.uiScale")}
        value={look().uiScale}
        onPick={(id) => updateSettings({ appearance: { uiScale: id } })}
      />
      <ScaleRow
        label={t("settings.radius")}
        value={look().radius}
        onPick={(id) => updateSettings({ appearance: { radius: id } })}
      />
      <ScaleRow
        label={t("settings.size")}
        value={look().size}
        onPick={(id) => updateSettings({ appearance: { size: id as SizeName } })}
      />
      <WidthRow />
      <DensityRow />
      <MotionRow />
    </Section>
  );
}
