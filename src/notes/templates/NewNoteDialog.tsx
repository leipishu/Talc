import { Show, createSignal } from "solid-js";
import { Portal } from "solid-js/web";
import { t } from "../../i18n";
import { capabilities } from "../../app/capabilities";
import { baseName } from "../fs";
import { Select } from "../../ui/Select";
import type { NewNoteLocation } from "../store/config";
import { TemplateDialog } from "./TemplateDialog";
import { TemplateList } from "./TemplateList";
import { useNewNoteTarget, useTemplateChoice } from "./useNewNote";
import { Button } from "../../ui/kit/core/Button";
import { isImeKey } from "../../app/ime";

/** 新建笔记：先挑模板，再起名字。
 *
 *  以前是"点一下就建一篇空的"，用户想用模板得先去命令面板找——模板功能
 *  等于藏在菜单里。现在把选择摆到面前，但只做一件事：选模板、写名字、
 *  选位置。写模板本身是另一个弹窗（`TemplateDialog`）。 */

function PlaceFields(props: {
  name: string;
  onName: (value: string) => void;
  dir: string | null;
  location: NewNoteLocation;
  onLocation: (value: NewNoteLocation) => void;
  folder: string;
  onFolder: (value: string) => void;
}) {
  return (
    <>
      <label class="nnew__field">
        <span>{t("notes.newNote.name")}</span>
        <input
          class="nnew__input nnew__input--name"
          value={props.name}
          autofocus
          onInput={(event) => props.onName(event.currentTarget.value)}
        />
      </label>

      <Show
        when={props.dir === null}
        fallback={
          <span class="nnew__field">
            {t("notes.newNote.here", { name: props.dir ? baseName(props.dir) : "" })}
          </span>
        }
      >
        <div class="nnew__field">
          <span>{t("notes.newNote.where")}</span>
          <Select
            label={t("notes.newNote.where")}
            value={props.location}
            options={[
              { id: "root", label: t("notes.newNote.atRoot") },
              { id: "current", label: t("notes.newNote.atCurrent") },
              { id: "folder", label: t("notes.newNote.atFolder") },
            ]}
            onChange={(id) => props.onLocation(id as NewNoteLocation)}
          />
        </div>
        <Show when={props.location === "folder"}>
          <input
            class="nnew__input nnew__input--dir"
            placeholder={t("notes.newNote.folderPlaceholder")}
            value={props.folder}
            onInput={(event) => props.onFolder(event.currentTarget.value)}
          />
        </Show>
      </Show>
    </>
  );
}

function Footer(props: {
  name: string;
  onName: (value: string) => void;
  dir: string | null;
  location: NewNoteLocation;
  onLocation: (value: NewNoteLocation) => void;
  folder: string;
  onFolder: (value: string) => void;
  onClose: () => void;
  onCreate: () => void;
}) {
  return (
    <footer class="nnew__foot">
      <PlaceFields
        name={props.name}
        onName={props.onName}
        dir={props.dir}
        location={props.location}
        onLocation={props.onLocation}
        folder={props.folder}
        onFolder={props.onFolder}
      />
      <div class="nnew__spacer" />
      <Button size="sm" onClick={props.onClose}>
        {t("settings.close")}
      </Button>
      <Button size="sm" tone="accent" onClick={props.onCreate}>
        {t("notes.newNote.create")}
      </Button>
    </footer>
  );
}

export function NewNoteDialog(props: { dir: string | null; onClose: () => void }) {
  const choice = useTemplateChoice();
  const target = useNewNoteTarget(() => props.dir);
  const [tplOpen, setTplOpen] = createSignal(false);

  const create = async (): Promise<void> => {
    if (await target.create(choice.body())) props.onClose();
  };

  return (
    <Portal>
      <div class="ndiff" onClick={props.onClose}>
        <div
          class="ndiff__panel ndiff__panel--slim"
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (isImeKey(event)) return;
            if (event.key === "Escape") props.onClose();
            if (event.key === "Enter" && event.target instanceof HTMLInputElement) void create();
          }}
        >
          <header class="ndiff__head">{t("notes.newNote.title")}</header>

          <div class="nnew">
            <Show when={capabilities().templates}>
              <TemplateList
                selected={choice.selected()}
                files={choice.files() ?? []}
                onPick={choice.setSelected}
                onNew={() => setTplOpen(true)}
              />
            </Show>
            <div class="nnew__previewWrap">
              <div class="nnew__group">{t("notes.newNote.preview")}</div>
              <pre class="nnew__preview">{choice.body()}</pre>
            </div>
          </div>

          <Footer
            name={target.name()}
            onName={target.setName}
            dir={props.dir}
            location={target.location()}
            onLocation={target.setLocation}
            folder={target.folder()}
            onFolder={target.setFolder}
            onClose={props.onClose}
            onCreate={() => void create()}
          />
        </div>
      </div>

      <Show when={tplOpen()}>
        <TemplateDialog
          onClose={() => setTplOpen(false)}
          onSaved={(path) => {
            void choice.refetch();
            choice.setSelected({ kind: "file", id: path });
          }}
        />
      </Show>
    </Portal>
  );
}
