import { t } from "../../../i18n";
import type { ArticleCover, CoverIndex } from "../../../ipc";
import { Dialog } from "../../kit/overlay/Dialog";
import { CoverThumb } from "./CoverThumb";
import { PickerFooter } from "./PickerFooter";
import { PickerSources } from "./PickerSources";
import { createCoverPicker } from "./pickerController";
import { selectionOfImage, type Selection } from "./pickerState";
import { NO_PRESS } from "./noPress";

function PickerPreview(props: { article: ArticleCover; selection: Selection | null }) {
  return (
    <div style={{ display: "flex", "flex-direction": "column", gap: "10px", "min-width": "0" }}>
      <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
        {t("covers.currentCover")}
      </span>
      <CoverThumb
        src={props.selection?.src ?? null}
        alt={props.article.title}
        label={t("covers.noCover")}
      />
      <div
        style={{
          "font-size": "var(--fs-meta)",
          color: "var(--text-2)",
          "word-break": "break-all",
        }}
      >
        {props.selection?.label ?? t("covers.noCover")}
      </div>
      <div
        style={{
          "font-size": "var(--fs-meta)",
          color: "var(--text-3)",
          "word-break": "break-all",
        }}
      >
        {props.article.path}
      </div>
    </div>
  );
}

/** 封面选择器：从推荐/其他文件夹、图床 URL 或本地上传里挑一张，预览后写回 frontmatter。 */
export function CoverPicker(props: {
  root: string;
  index: CoverIndex;
  article: ArticleCover;
  onClose: () => void;
  onDone: () => void;
}) {
  const picker = createCoverPicker(props);
  const title = () => t("covers.pickerTitle", { title: props.article.title || props.article.path });

  return (
    <Dialog label={title()} size="wide" style={NO_PRESS} onClose={props.onClose}>
      <header class="sheet__head">
        <h2>{title()}</h2>
      </header>
      <div
        style={{
          display: "grid",
          "grid-template-columns": "260px minmax(0, 1fr)",
          gap: "18px",
          padding: "0 18px 14px",
        }}
      >
        <PickerPreview article={props.article} selection={picker.selection()} />
        <PickerSources
          folder={picker.folder()}
          folderOptions={picker.folderOptions()}
          onFolder={picker.setFolder}
          images={picker.images()}
          selectedValue={picker.selection()?.value ?? null}
          onPick={(image) => picker.setSelection(selectionOfImage(image))}
          url={picker.url()}
          onUrl={picker.setUrl}
          onUseUrl={picker.useUrl}
          onUpload={picker.upload}
          busy={picker.busy()}
        />
      </div>
      <PickerFooter
        fields={picker.fields()}
        field={picker.field()}
        onField={picker.setField}
        selection={picker.selection()}
        error={picker.error()}
        busy={picker.busy()}
        onClose={props.onClose}
        onApply={picker.apply}
      />
    </Dialog>
  );
}
