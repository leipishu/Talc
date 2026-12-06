import { Show, createSignal } from "solid-js";
import { t } from "../../i18n";
import { IconCheck, IconPen, IconPlus } from "../icons";
import type { LauncherActions } from "./actions";
import { AddWidgets } from "./add-dialog";
import type { WidgetDef } from "./layout";
import type { LauncherState } from "./state";

function ViewSwitch(props: {
  view: "cards" | "minimal";
  onView: (view: "cards" | "minimal") => void;
}) {
  return (
    <div class="island__views">
      <button classList={{ "is-on": props.view === "cards" }} onClick={() => props.onView("cards")}>
        {t("launcher.cards")}
      </button>
      <button
        classList={{ "is-on": props.view === "minimal" }}
        onClick={() => props.onView("minimal")}
      >
        {t("launcher.minimal")}
      </button>
    </div>
  );
}

function EditRows(props: { onAdd: () => void; onReset: () => void; onDone: () => void }) {
  return (
    <>
      <button class="island__row" onClick={props.onAdd}>
        {t("launcher.addWidget")}
        <IconPlus size={12} />
      </button>
      <p class="island__hint">{t("launcher.editHint")}</p>
      <button class="island__reset" onClick={props.onReset}>
        {t("launcher.resetLayout")}
      </button>
      <button class="island__row" onClick={props.onDone}>
        {t("launcher.done")}
        <IconCheck size={13} />
      </button>
    </>
  );
}

function Panel(props: {
  view: "cards" | "minimal";
  onView: (view: "cards" | "minimal") => void;
  editing: boolean;
  onEdit: (editing: boolean) => void;
  onAdd: () => void;
  onReset: () => void;
  onClose: () => void;
}) {
  return (
    <div class="island__panel">
      <ViewSwitch view={props.view} onView={props.onView} />
      <Show
        when={props.editing}
        fallback={
          <button
            class="island__row"
            onClick={() => {
              props.onEdit(true);
              props.onClose();
            }}
          >
            {t("launcher.edit")}
            <IconPen size={13} />
          </button>
        }
      >
        <EditRows
          onAdd={props.onAdd}
          onReset={props.onReset}
          onDone={() => {
            props.onEdit(false);
            props.onClose();
          }}
        />
      </Show>
    </div>
  );
}

/** 右下角浮岛：切视图、进编辑模式、添加组件、恢复布局。 */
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
  const [open, setOpen] = createSignal(false);
  const [adding, setAdding] = createSignal(false);

  return (
    <>
      <div class="island">
        <Show when={open()}>
          <div class="island__scrim" onClick={() => setOpen(false)} />
          <Panel
            view={props.view}
            onView={props.onView}
            editing={props.editing}
            onEdit={props.onEdit}
            onAdd={() => setAdding(true)}
            onReset={props.onReset}
            onClose={() => setOpen(false)}
          />
        </Show>
        <button
          class="island__btn"
          title={t("launcher.edit")}
          aria-expanded={open()}
          onClick={() => setOpen(!open())}
        >
          <IconPlus size={16} />
        </button>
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
