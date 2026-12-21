import { For, Show } from "solid-js";
import { t } from "../../../i18n";
import type { CoverImage } from "../../../ipc";
import { Button } from "../../kit/core/Button";
import { Select } from "../../Select";
import { CoverThumb } from "./CoverThumb";
import { repoSrc } from "./coverDisplay";

function CandidateCard(props: { image: CoverImage; selected: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      class="ui-hit"
      title={props.image.path}
      onClick={() => props.onPick()}
      style={{
        display: "flex",
        "flex-direction": "column",
        gap: "4px",
        padding: "5px",
        border: "1px solid var(--stroke)",
        "border-radius": "var(--r-md)",
        background: "var(--bg-canvas)",
        "text-align": "left",
        cursor: "pointer",
        "box-shadow": props.selected ? "inset 0 0 0 1.5px var(--accent)" : "none",
      }}
    >
      <CoverThumb
        src={repoSrc(props.image.path)}
        alt={props.image.name}
        label={t("covers.previewFailed")}
        radius="var(--r-sm)"
      />
      <span
        style={{
          "font-size": "var(--fs-meta)",
          color: "var(--text-1)",
          overflow: "hidden",
          "text-overflow": "ellipsis",
          "white-space": "nowrap",
        }}
      >
        {props.image.name}
      </span>
      <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
        {props.image.used_by.length > 0
          ? t("covers.usedBy", { count: props.image.used_by.length })
          : t("covers.unused")}
      </span>
    </button>
  );
}

function CandidateGrid(props: {
  images: CoverImage[];
  selectedValue: string | null;
  onPick: (image: CoverImage) => void;
}) {
  return (
    <Show
      when={props.images.length > 0}
      fallback={
        <p class="art-hint" style={{ margin: "8px 0" }}>
          {t("covers.noCandidates")}
        </p>
      }
    >
      <div
        style={{
          display: "grid",
          "grid-template-columns": "repeat(auto-fill, minmax(130px, 1fr))",
          gap: "8px",
          "max-height": "260px",
          overflow: "auto",
        }}
      >
        <For each={props.images}>
          {(image) => (
            <CandidateCard
              image={image}
              selected={props.selectedValue === image.url}
              onPick={() => props.onPick(image)}
            />
          )}
        </For>
      </div>
    </Show>
  );
}

interface SourcesProps {
  folder: string;
  folderOptions: { id: string; label: string }[];
  onFolder: (folder: string) => void;
  images: CoverImage[];
  selectedValue: string | null;
  onPick: (image: CoverImage) => void;
  url: string;
  onUrl: (url: string) => void;
  onUseUrl: () => void;
  onUpload: () => void;
  busy: boolean;
}

/** 选择器右栏：文件夹切换、候选网格、本地上传与图床 URL。 */
export function PickerSources(props: SourcesProps) {
  return (
    <div style={{ display: "flex", "flex-direction": "column", gap: "10px", "min-width": "0" }}>
      <div style={{ display: "flex", gap: "8px", "align-items": "center" }}>
        <div style={{ flex: "1", "min-width": "0" }}>
          <Select
            value={props.folder}
            options={props.folderOptions}
            onChange={props.onFolder}
            label={t("covers.uploadFolder")}
          />
        </div>
        <Button size="sm" disabled={props.busy || !props.folder} onClick={() => props.onUpload()}>
          {t("covers.uploadPickOne")}
        </Button>
      </div>
      <CandidateGrid
        images={props.images}
        selectedValue={props.selectedValue}
        onPick={props.onPick}
      />
      <div style={{ display: "flex", gap: "8px", "align-items": "center" }}>
        <input
          class="art-new__input"
          placeholder={t("covers.remoteInput")}
          aria-label={t("covers.remoteInput")}
          value={props.url}
          onInput={(event) => props.onUrl(event.currentTarget.value)}
        />
        <Button size="sm" appearance="ghost" onClick={() => props.onUseUrl()}>
          {t("covers.remoteUse")}
        </Button>
      </div>
    </div>
  );
}
