import { For, Show, createMemo, createResource, createSignal } from "solid-js";
import { t } from "../../i18n";
import { fsRev, showToast } from "../../app/store";
import { siteData, sitePatchData, type DataEntry, type DataFile } from "../../ipc";
import { Select } from "../Select";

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
          <span>{props.name}</span>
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

/** 一个数据文件：条目做小标题，字段逐行。 */
function EntryBlock(props: { root: string; file: string; entry: DataEntry; onSaved: () => void }) {
  return (
    <>
      <div class="art-group" title={props.entry.key}>
        <span>▾</span>
        <span class="art-title">{props.entry.key}</span>
      </div>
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
    </>
  );
}

/** 数据页签：先选文件，再看表。
 *
 *  这些表是 front-matter 的引用源（`authors: [slorber]`），改错会在构建时炸；
 *  所以只允许改字段值，不提供「新增 / 删除条目」——那需要重排整个文件。 */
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
  const readOnly = createMemo(() => (current()?.entries ?? []).some((entry) => !entry.writable));

  return (
    <Show when={files()?.length} fallback={<p class="art-hint">{t("site.dataEmpty")}</p>}>
      <div class="art-new">
        <Select
          label={t("site.tabData")}
          value={current()?.path ?? ""}
          options={options()}
          onChange={setPicked}
        />
      </div>
      <Show when={readOnly()}>
        <p class="art-hint">{t("site.dataReadOnly")}</p>
      </Show>
      <div class="site">
        <Show when={current()}>
          {(file) => (
            <For each={file().entries}>
              {(entry) => (
                <EntryBlock
                  root={props.root}
                  file={file().path}
                  entry={entry}
                  onSaved={() => void refetch()}
                />
              )}
            </For>
          )}
        </Show>
      </div>
    </Show>
  );
}
