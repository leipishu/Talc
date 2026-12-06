import { Show, createSignal, type JSX } from "solid-js";
import { t } from "../../i18n";
import { IconCheck, IconGrid, IconList, IconPen, IconPlus, IconRefresh } from "../icons";
import type { LauncherActions } from "./actions";
import { AddWidgets } from "./add-dialog";
import type { WidgetDef } from "./layout";
import type { LauncherState } from "./state";

function Tool(props: { title: string; on?: boolean; onClick: () => void; children: JSX.Element }) {
  return (
    <button
      class="island__btn"
      classList={{ "is-on": props.on }}
      title={props.title}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

function Tools(props: {
  view: "cards" | "minimal";
  onView: (view: "cards" | "minimal") => void;
  editing: boolean;
  onEdit: (editing: boolean) => void;
  onAdd: () => void;
  onReset: () => void;
}) {
  return (
    <Show
      when={props.view === "cards"}
      fallback={
        <Tool title={t("launcher.cards")} onClick={() => props.onView("cards")}>
          <IconGrid size={15} />
        </Tool>
      }
    >
      <Show
        when={props.editing}
        fallback={
          <>
            <Tool title={t("launcher.minimal")} onClick={() => props.onView("minimal")}>
              <IconList size={15} />
            </Tool>
            <span class="island__sep" />
            <Tool title={t("launcher.edit")} onClick={() => props.onEdit(true)}>
              <IconPen size={15} />
            </Tool>
          </>
        }
      >
        <Tool title={t("launcher.minimal")} onClick={() => props.onView("minimal")}>
          <IconList size={15} />
        </Tool>
        <span class="island__sep" />
        <Tool title={t("launcher.addWidget")} onClick={props.onAdd}>
          <IconPlus size={16} />
        </Tool>
        <Tool title={t("launcher.resetLayout")} onClick={props.onReset}>
          <IconRefresh size={15} />
        </Tool>
        <span class="island__sep" />
        <Tool title={t("launcher.done")} on onClick={() => props.onEdit(false)}>
          <IconCheck size={15} />
        </Tool>
      </Show>
    </Show>
  );
}

/** 右下角浮岛：一条常驻图标胶囊，不做二级菜单。
 *  卡片模式：切极简、进编辑；编辑模式：加组件、恢复、完成。 */
export function Island(props: {
  view: "cards" | "minimal";
  onView: (view: "cards" | "minimal") => void;
  editing: boolean;
  onEdit: (editing: boolean) => void;
  state: LauncherState;
  actions: LauncherActions;
  available: WidgetDef[];
  onAdd: (id: string) => void;
  onReset: () => void;
}) {
  const [adding, setAdding] = createSignal(false);

  return (
    <>
      <div class="island">
        <Tools
          view={props.view}
          onView={props.onView}
          editing={props.editing}
          onEdit={props.onEdit}
          onAdd={() => setAdding(true)}
          onReset={props.onReset}
        />
      </div>

      <AddWidgets
        open={adding()}
        state={props.state}
        actions={props.actions}
        available={props.available}
        onAdd={(id) => {
          props.onAdd(id);
          setAdding(false);
        }}
        onClose={() => setAdding(false)}
      />
    </>
  );
}
