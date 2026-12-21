import { Match, Show, Switch } from "solid-js";
import type { CoverIndex } from "../../../ipc";
import { DeleteCoverDialog } from "./DeleteCoverDialog";
import { RenameCoverDialog } from "./RenameCoverDialog";
import { ResizeCoverDialog } from "./ResizeCoverDialog";

export type ManageKind = "delete" | "rename" | "resize";

export interface ManageTarget {
  kind: ManageKind;
  path: string;
}

/** 封面文件管理弹层：按操作类型分派删除 / 重命名 / 调整大小。 */
export function CoverManageDialog(props: {
  root: string;
  index: CoverIndex;
  target: ManageTarget;
  onClose: () => void;
  onDone: () => void;
}) {
  const image = () =>
    props.index.folders
      .flatMap((folder) => folder.images)
      .find((item) => item.path === props.target.path) ?? null;

  return (
    <Show when={image()}>
      {(item) => (
        <Switch>
          <Match when={props.target.kind === "delete"}>
            <DeleteCoverDialog
              root={props.root}
              index={props.index}
              image={item()}
              onClose={props.onClose}
              onDone={props.onDone}
            />
          </Match>
          <Match when={props.target.kind === "rename"}>
            <RenameCoverDialog
              root={props.root}
              image={item()}
              onClose={props.onClose}
              onDone={props.onDone}
            />
          </Match>
          <Match when={props.target.kind === "resize"}>
            <ResizeCoverDialog
              root={props.root}
              index={props.index}
              image={item()}
              onClose={props.onClose}
              onDone={props.onDone}
            />
          </Match>
        </Switch>
      )}
    </Show>
  );
}
