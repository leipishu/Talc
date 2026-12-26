import { For, Show, createMemo, createResource, createSignal } from "solid-js";
import { t } from "../../i18n";
import { fsRev, showToast } from "../../app/store";
import { siteData, sitePatchData, type DataEntry, type DataFile } from "../../ipc";
import { Select } from "../Select";
import { CARD, CARD_GRID, CARD_HEAD, CARD_NOTE, CARD_TITLE } from "./cardStyles";
import { isImeKey } from "../../app/ime";

/** 就地编辑一个字段值：回车保存，Esc 取消。 */
function FieldEditor(props: {
  root: string;
  file: string;
  entry: string;
  name: string;
  value: string;
  onDone: () => void;
}) {
  const [draft, setDraft] = createSignal(props.value);

  const commit = async () => {
    try {
      const result = await sitePatchData(props.root, props.file, props.entry, props.name, draft());
      showToast(result.applied ? t("site.patchDone") : t("site.patchRefused"));
    } catch {
      showToast(t("site.patchRefused"));
    }
    props.onDone();
  };

  return (
    <div class="art-new">
      <input
        class="art-new__input"
        value={draft()}
        ref={(el) => el.focus()}
        onInput={(event) => setDraft(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (isImeKey(event)) return;
          if (event.key === "Enter") {
            event.preventDefault();
            void commit();
          }
          if (event.key === "Escape") {
            event.preventDefault();
            props.onDone();
          }
        }}
      />
    </div>
  );
}

/** 一条字段：点开就地改。列表形式的表不可写，连点击态都不给。 */
function FieldRow(props: {
  root: string;
  file: string;
  entry: DataEntry;
  name: string;
  value: string;
  onSaved: () => void;
}) {
  const [editing, setEditing] = createSignal(false);
  const editable = () => props.entry.writable;

  return (
    <Show
      when={editing()}
      fallback={
        <div
          class="site__row"
          role={editable() ? "button" : undefined}
          tabIndex={editable() ? 0 : undefined}
          style={editable() ? { cursor: "pointer" } : undefined}
          onClick={() => editable() && setEditing(true)}
        >
          <span>{props.name === "value" ? t("site.dataValue") : props.name}</span>
          <b title={props.value}>{props.value || "—"}</b>
        </div>
      }
    >
      <FieldEditor
        root={props.root}
        file={props.file}
        entry={props.entry.key}
        name={props.name}
        value={props.value}
        onDone={() => {
          setEditing(false);
          props.onSaved();
        }}
      />
    </Show>
  );
}

/** 一条记录一张卡片：键做标题，字段逐行。 */
function EntryCard(props: { root: string; file: string; entry: DataEntry; onSaved: () => void }) {
  return (
    <div style={CARD}>
      <div style={CARD_HEAD}>
        <span style={CARD_TITLE} title={props.entry.key}>
          {props.entry.key}
        </span>
      </div>
      <Show when={!props.entry.writable}>
        <div style={CARD_NOTE}>{t("site.dataReadOnly")}</div>
      </Show>
      <For each={props.entry.fields}>
        {(field) => (
          <FieldRow
            root={props.root}
            file={props.file}
            entry={props.entry}
            name={field.name}
            value={field.value}
            onSaved={props.onSaved}
          />
        )}
      </For>
    </div>
  );
}

/** 数据页签：先选文件，再看表。
 *
 *  表里每一条记录是一张卡片——`class_name`、每个工具各一张，
 *  不再把整份列表摊成一长串字段行。 */
export function DataList(props: { root: string }) {
  const [files, { refetch }] = createResource(
    () => [props.root, fsRev()] as const,
    ([path]) => siteData(path),
  );
  const [picked, setPicked] = createSignal("");

  const options = createMemo(() =>
    (files() ?? []).map((file: DataFile) => ({ id: file.path, label: file.path })),
  );
  const current = createMemo(() => {
    const list = files() ?? [];
    return list.find((file) => file.path === picked()) ?? list[0];
  });

  return (
    <Show when={files()?.length} fallback={<p class="empty-state">{t("site.dataEmpty")}</p>}>
      <div class="art-new">
        <Select
          label={t("site.tabData")}
          value={current()?.path ?? ""}
          options={options()}
          onChange={setPicked}
        />
      </div>
      <Show when={current()}>
        {(file) => (
          <div style={CARD_GRID}>
            <For each={file().entries}>
              {(entry) => (
                <EntryCard
                  root={props.root}
                  file={file().path}
                  entry={entry}
                  onSaved={() => void refetch()}
                />
              )}
            </For>
          </div>
        )}
      </Show>
    </Show>
  );
}
