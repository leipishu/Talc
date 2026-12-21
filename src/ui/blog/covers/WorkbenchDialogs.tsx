import { Show } from "solid-js";
import type { CoverIndex } from "../../../ipc";
import { AssignArticlesDialog } from "./AssignArticlesDialog";
import { CoverPicker } from "./CoverPicker";
import { UploadCoverDialog } from "./UploadCoverDialog";

export interface AssignTarget {
  value: string;
  label: string;
}

/** 工作台挂载的三个弹层：选封面、分配给文章、上传封面。数据都从当前索引现取。 */
export function WorkbenchDialogs(props: {
  root: string;
  index: CoverIndex | null;
  pickerPath: string | null;
  assignTarget: AssignTarget | null;
  uploadOpen: boolean;
  onClosePicker: () => void;
  onCloseAssign: () => void;
  onCloseUpload: () => void;
  onChanged: () => void;
  onUploaded: () => void;
}) {
  const article = () =>
    props.index?.articles.find((item) => item.path === props.pickerPath) ?? null;

  return (
    <>
      <Show when={article()}>
        {(item) => (
          <Show when={props.index}>
            {(data) => (
              <CoverPicker
                root={props.root}
                index={data()}
                article={item()}
                onClose={props.onClosePicker}
                onDone={props.onChanged}
              />
            )}
          </Show>
        )}
      </Show>
      <Show when={props.assignTarget}>
        {(target) => (
          <Show when={props.index}>
            {(data) => (
              <AssignArticlesDialog
                root={props.root}
                index={data()}
                value={target().value}
                label={target().label}
                onClose={props.onCloseAssign}
                onDone={props.onChanged}
              />
            )}
          </Show>
        )}
      </Show>
      <Show when={props.uploadOpen ? props.index : null}>
        {(data) => (
          <UploadCoverDialog
            root={props.root}
            index={data()}
            onClose={props.onCloseUpload}
            onDone={props.onUploaded}
          />
        )}
      </Show>
    </>
  );
}

interface DialogState {
  pickerPath: () => string | null;
  setPickerPath: (value: string | null) => void;
  assignTarget: () => AssignTarget | null;
  setAssignTarget: (value: AssignTarget | null) => void;
  uploadOpen: () => boolean;
  setUploadOpen: (value: boolean) => void;
}

/** 工作台内嵌的弹层宿主：把关闭动作收在一处，工作台本体不必逐个传回调。 */
export function WorkbenchDialogsHost(props: {
  root: string;
  index: CoverIndex | null;
  state: DialogState;
  onUploaded: () => void;
}) {
  const close = () => {
    props.state.setPickerPath(null);
    props.state.setAssignTarget(null);
  };
  return (
    <WorkbenchDialogs
      root={props.root}
      index={props.index}
      pickerPath={props.state.pickerPath()}
      assignTarget={props.state.assignTarget()}
      uploadOpen={props.state.uploadOpen()}
      onClosePicker={() => props.state.setPickerPath(null)}
      onCloseAssign={() => props.state.setAssignTarget(null)}
      onCloseUpload={() => props.state.setUploadOpen(false)}
      onChanged={close}
      onUploaded={props.onUploaded}
    />
  );
}
