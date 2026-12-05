import { Show, createMemo, createSignal } from "solid-js";
import { t } from "../../i18n";
import {
  createFolderIn,
  moveNoteFiles,
  refreshTree,
  renameNoteFile,
  trashNoteFiles,
} from "../fileOps";
import { loadInto } from "../io";
import { openNewNote } from "../templates/store";
import { activeTab } from "../store/tabs";
import { TreeBody, TreeHead } from "./TreeBody";
import { TreeMenu } from "./TreeMenu";
import { menuItems } from "./actions";
import type { MenuActions } from "./actions";
import type { Row } from "./rows";
import { useTreeRows } from "./useTree";
import { useLiveRefresh } from "./useLive";
import { useTreeMenu } from "./useTreeMenu";
import { useSelection } from "./useSelection";

/** 文件树：数据在 `useTree`、选择在 `useSelection`、渲染在 `TreeBody`，
 *  这里只负责把它们接起来，外加右键菜单。 */
export function FileExplorer() {
  const tree = useTreeRows();
  const selection = useSelection(() => tree.rows());
  const [renaming, setRenaming] = createSignal<string | null>(null);

  const activePath = createMemo(() => activeTab()?.path ?? null);

  const pick = (row: Row, event: MouseEvent): void => {
    selection.pick(row.node.path, event);
    if (row.node.kind === "dir") tree.toggle(row.node.path);
    else void loadInto(row.node.path);
  };

  const finishRename = (path: string, name: string | null): void => {
    setRenaming(null);
    if (name !== null) void renameNoteFile(path, name);
  };

  const actions: MenuActions = {
    startRename: (path) => setRenaming(path),
    afterCreate: (path) => setRenaming(path),
    selection: () => selection.paths(),
    trashMany: (paths) => void trashNoteFiles(paths),
  };

  const { menu, setMenu, onContext } = useTreeMenu(selection.collapseTo);
  useLiveRefresh();

  return (
    <div class="ntree">
      <TreeHead
        query={tree.query()}
        onQuery={tree.setQuery}
        onRefresh={() => refreshTree()}
        onNewNote={() => openNewNote()}
        onNewFolder={() => void createFolderIn().then((path) => setRenaming(path))}
      />

      <TreeBody
        rows={tree.rows()}
        closed={tree.closed()}
        selected={selection.selected()}
        activePath={activePath()}
        renaming={renaming()}
        empty={tree.query().trim() ? t("notes.tree.noMatch") : t("notes.tree.empty")}
        onToggle={tree.toggle}
        onPick={pick}
        onRename={finishRename}
        onMove={(paths, toDir) => void moveNoteFiles(paths, toDir)}
        onContext={onContext}
      />

      <Show when={menu()}>
        {(state) => (
          <TreeMenu
            x={state().x}
            y={state().y}
            items={menuItems(state().target, actions)}
            onClose={() => setMenu(null)}
          />
        )}
      </Show>
    </div>
  );
}
