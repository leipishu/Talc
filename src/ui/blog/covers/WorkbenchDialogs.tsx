import { Show } from "solid-js";
import type { CoverIndex } from "../../../ipc";
import { AssignArticlesDialog } from "./AssignArticlesDialog";
import { CoverManageDialog, type ManageTarget } from "./CoverManageDialog";
import { CoverPicker } from "./CoverPicker";
import { UploadCoverDialog } from "./UploadCoverDialog";

export interface AssignTarget {
  value: string;
  label: string;
}

interface DialogState {
  pickerPath: () => string | null;
  setPickerPath: (value: string | null) => void;
  assignTarget: () => AssignTarget | null;
  setAssignTarget: (value: AssignTarget | null) => void;
  uploadOpen: () => boolean;
  setUploadOpen: (value: boolean) => void;
  manage: () => ManageTarget | null;
  setManage: (value: ManageTarget | null) => void;
}

function PickerHost(props: {
  root: string;
  index: CoverIndex;
  path: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const article = () => props.index.articles.find((item) => item.path === props.path);
  return (
    <Show when={article()}>
      {(item) => (
        <CoverPicker
          root={props.root}
          index={props.index}
          article={item()}
          onClose={props.onClose}
          onDone={props.onDone}
        />
      )}
    </Show>
  );
}

function AssignHost(props: {
  root: string;
  index: CoverIndex;
  target: AssignTarget;
  onClose: () => void;
  onDone: () => void;
}) {
  return (
    <AssignArticlesDialog
      root={props.root}
      index={props.index}
      value={props.target.value}
      label={props.target.label}
      onClose={props.onClose}
      onDone={props.onDone}
    />
  );
}

function UploadHost(props: {
  root: string;
  index: CoverIndex;
  onClose: () => void;
  onDone: () => void;
}) {
  return (
    <UploadCoverDialog
      root={props.root}
      index={props.index}
      onClose={props.onClose}
      onDone={props.onDone}
    />
  );
}

function ManageHost(props: {
  root: string;
  index: CoverIndex;
  target: ManageTarget;
  onClose: () => void;
}) {
  return (
    <CoverManageDialog
      root={props.root}
      index={props.index}
      target={props.target}
      onClose={props.onClose}
      onDone={props.onClose}
    />
  );
}

/** 工作台挂载的四个弹层：选封面、分配给文章、上传封面、封面文件管理。数据都从当前索引现取。 */
export function WorkbenchDialogs(props: {
  root: string;
  index: CoverIndex | null;
  state: DialogState;
  onChanged: () => void;
  onUploaded: () => void;
}) {
  const data = () => props.index;
  return (
    <>
      <Show when={props.state.pickerPath() ? data() : null}>
        {(index) => (
          <PickerHost
            root={props.root}
            index={index()}
            path={props.state.pickerPath() ?? ""}
            onClose={() => props.state.setPickerPath(null)}
            onDone={props.onChanged}
          />
        )}
      </Show>
      <Show when={props.state.assignTarget() ? data() : null}>
        {(index) => (
          <AssignHost
            root={props.root}
            index={index()}
            target={props.state.assignTarget() ?? { value: "", label: "" }}
            onClose={() => props.state.setAssignTarget(null)}
            onDone={props.onChanged}
          />
        )}
      </Show>
      <Show when={props.state.uploadOpen() ? data() : null}>
        {(index) => (
          <UploadHost
            root={props.root}
            index={index()}
            onClose={() => props.state.setUploadOpen(false)}
            onDone={props.onUploaded}
          />
        )}
      </Show>
      <Show when={props.state.manage() ? data() : null}>
        {(index) => (
          <ManageHost
            root={props.root}
            index={index()}
            target={props.state.manage() ?? { kind: "delete", path: "" }}
            onClose={() => props.state.setManage(null)}
          />
        )}
      </Show>
    </>
  );
}

/** 工作台内嵌的弹层宿主：把关闭动作收在一处，工作台本体不必逐个传回调。 */
export function WorkbenchDialogsHost(props: {
  root: string;
  index: CoverIndex | null;
  state: DialogState;
  onUploaded: () => void;
}) {
  return (
    <WorkbenchDialogs
      root={props.root}
      index={props.index}
      state={props.state}
      onChanged={() => {
        props.state.setPickerPath(null);
        props.state.setAssignTarget(null);
      }}
      onUploaded={props.onUploaded}
    />
  );
}
