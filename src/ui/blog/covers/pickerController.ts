import { createMemo, createSignal } from "solid-js";
import type { ArticleCover, CoverIndex } from "../../../ipc";
import { t } from "../../../i18n";
import { writableField } from "./coverActions";
import {
  defaultFolder,
  folderOptionsOf,
  initialSelection,
  orderedImages,
  remoteSelection,
  runApply,
  runUpload,
  selectionOfImage,
  writableFieldsOf,
  type Selection,
} from "./pickerState";

export interface PickerProps {
  root: string;
  index: CoverIndex;
  article: ArticleCover;
  onClose: () => void;
  onDone: () => void;
}

function createPickerSignals(props: PickerProps) {
  const [field, setField] = createSignal(writableField(props.index, props.article) ?? "");
  const [folder, setFolder] = createSignal(defaultFolder(props.index, props.article));
  const [selection, setSelection] = createSignal<Selection | null>(initialSelection(props.article));
  const [url, setUrl] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  return {
    field,
    setField,
    folder,
    setFolder,
    selection,
    setSelection,
    url,
    setUrl,
    busy,
    setBusy,
    error,
    setError,
  };
}

type PickerSignals = ReturnType<typeof createPickerSignals>;

function createPickerActions(props: PickerProps, state: PickerSignals) {
  const upload = () =>
    void runUpload({
      root: props.root,
      folder: state.folder(),
      setBusy: state.setBusy,
      setError: state.setError,
      onPicked: (image) => state.setSelection(selectionOfImage(image)),
    });

  const useUrl = () => {
    const next = remoteSelection(state.url());
    if (!next) {
      state.setError(t("covers.remoteInvalid"));
      return;
    }
    state.setError("");
    state.setSelection(next);
  };

  const apply = () => {
    const current = state.selection();
    if (!current) return;
    void runApply({
      root: props.root,
      article: props.article,
      field: state.field(),
      selection: current,
      setBusy: state.setBusy,
      setError: state.setError,
      onApplied: props.onDone,
    });
  };

  return { upload, useUrl, apply };
}

/** 选择器的状态与动作：字段、文件夹、当前选中项、上传与写回。 */
export function createCoverPicker(props: PickerProps) {
  const state = createPickerSignals(props);
  const actions = createPickerActions(props, state);
  const fields = () => writableFieldsOf(props.index, props.article);
  const folderOptions = createMemo(() => folderOptionsOf(props.index));
  const images = createMemo(() =>
    orderedImages(
      props.index.folders.find((item) => item.path === state.folder())?.images ?? [],
      props.article.path,
    ),
  );
  return { ...state, ...actions, fields, folderOptions, images };
}
