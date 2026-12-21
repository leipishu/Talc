import { Show } from "solid-js";
import { t } from "../../../i18n";
import type { CoverImage, CoverIndex } from "../../../ipc";
import { Button } from "../../kit/core/Button";
import { Dialog } from "../../kit/overlay/Dialog";
import { CoverThumb } from "./CoverThumb";
import { formatBytes, repoSrc } from "./coverDisplay";
import { NO_PRESS } from "./noPress";
import { useResizeCover } from "./resizeState";

function SizeField(props: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label
      style={{
        display: "flex",
        gap: "6px",
        "align-items": "center",
        "font-size": "var(--fs-meta)",
        color: "var(--text-2)",
      }}
    >
      <span style={{ color: "var(--text-3)" }}>{props.label}</span>
      <input
        class="art-new__input"
        style={{ width: "84px" }}
        type="number"
        min="16"
        max="8192"
        value={props.value}
        onChange={(event) => props.onChange(Number(event.currentTarget.value))}
      />
    </label>
  );
}

function SectionTitle(props: { children: string }) {
  return (
    <span style={{ "font-size": "var(--fs-ui)", "font-weight": 500, color: "var(--text-1)" }}>
      {props.children}
    </span>
  );
}

function StandardSection(props: {
  width: number;
  height: number;
  busy: boolean;
  onWidth: (value: number) => void;
  onHeight: (value: number) => void;
  onSave: () => void;
}) {
  return (
    <div style={{ display: "flex", "flex-direction": "column", gap: "6px" }}>
      <SectionTitle>{t("covers.resizeStandard")}</SectionTitle>
      <div style={{ display: "flex", gap: "10px", "align-items": "center", "flex-wrap": "wrap" }}>
        <SizeField label={t("covers.width")} value={props.width} onChange={props.onWidth} />
        <SizeField label={t("covers.height")} value={props.height} onChange={props.onHeight} />
        <Button size="sm" appearance="ghost" disabled={props.busy} onClick={() => props.onSave()}>
          {t("covers.resizeSaveStandard")}
        </Button>
      </div>
      <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
        {t("covers.resizeStandardHint")}
      </span>
    </div>
  );
}

function TargetSection(props: {
  width: number;
  height: number;
  busy: boolean;
  canStandard: boolean;
  onWidth: (value: number) => void;
  onHeight: (value: number) => void;
  onStandard: () => void;
  onCustom: () => void;
}) {
  return (
    <div style={{ display: "flex", "flex-direction": "column", gap: "6px" }}>
      <SectionTitle>{t("covers.resizeTarget")}</SectionTitle>
      <div style={{ display: "flex", gap: "10px", "align-items": "center", "flex-wrap": "wrap" }}>
        <SizeField label={t("covers.width")} value={props.width} onChange={props.onWidth} />
        <SizeField label={t("covers.height")} value={props.height} onChange={props.onHeight} />
        <Button
          size="sm"
          appearance="ghost"
          disabled={props.busy || !props.canStandard}
          onClick={() => props.onStandard()}
        >
          {t("covers.resizeToStandard")}
        </Button>
        <Button size="sm" tone="accent" disabled={props.busy} onClick={() => props.onCustom()}>
          {t("covers.resizeApply")}
        </Button>
      </div>
      <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
        {t("covers.resizeHint")}
      </span>
    </div>
  );
}

function ResizeSummary(props: { image: CoverImage; current: CoverImage }) {
  const dims = () =>
    props.current.width && props.current.height
      ? `${props.current.width} × ${props.current.height}`
      : "—";
  return (
    <div style={{ display: "flex", gap: "12px", "align-items": "center" }}>
      <div style={{ width: "120px", flex: "none" }}>
        <CoverThumb
          src={repoSrc(props.image.path)}
          alt={props.image.name}
          label={t("covers.previewFailed")}
          radius="var(--r-sm)"
        />
      </div>
      <div style={{ display: "flex", "flex-direction": "column", gap: "2px", "min-width": "0" }}>
        <span
          style={{
            "font-size": "var(--fs-meta)",
            color: "var(--text-1)",
            "word-break": "break-all",
            "font-family": "var(--font-mono)",
          }}
        >
          {props.image.name}
        </span>
        <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-2)" }}>
          {t("covers.resizeCurrent")}: {dims()} · {formatBytes(props.current.bytes)}
        </span>
      </div>
    </div>
  );
}

/** 调整封面大小：保存本站标准尺寸，或按标准 / 手输宽高一键缩放。 */
export function ResizeCoverDialog(props: {
  root: string;
  index: CoverIndex;
  image: CoverImage;
  onClose: () => void;
  onDone: () => void;
}) {
  const state = useResizeCover(props);
  return (
    <Dialog label={t("covers.resizeTitle")} size="md" style={NO_PRESS} onClose={props.onClose}>
      <header class="sheet__head">
        <h2>{t("covers.resizeTitle")}</h2>
      </header>
      <div
        style={{ display: "flex", "flex-direction": "column", gap: "12px", padding: "12px 16px" }}
      >
        <ResizeSummary image={props.image} current={state.current()} />
        <StandardSection
          width={state.stdW()}
          height={state.stdH()}
          busy={state.busy()}
          onWidth={state.setStdW}
          onHeight={state.setStdH}
          onSave={state.saveStandard}
        />
        <TargetSection
          width={state.targetW()}
          height={state.targetH()}
          busy={state.busy()}
          canStandard={Boolean(state.standard())}
          onWidth={state.setTargetW}
          onHeight={state.setTargetH}
          onStandard={state.resizeStandard}
          onCustom={() => state.resize(state.targetW(), state.targetH())}
        />
        <Show when={state.error()}>
          <span style={{ "font-size": "var(--fs-meta)", color: "var(--danger)" }}>
            {state.error()}
          </span>
        </Show>
        <div style={{ display: "flex", "justify-content": "flex-end" }}>
          <Button size="sm" appearance="ghost" onClick={() => props.onClose()}>
            {t("covers.close")}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
