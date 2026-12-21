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
