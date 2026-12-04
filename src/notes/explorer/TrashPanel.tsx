import { For, Show, createResource, createSignal } from "solid-js";
import { Portal } from "solid-js/web";
import type { TrashEntry } from "../../ipc";
import { t } from "../../i18n";
import { IconRefresh, IconTrash } from "../../ui/icons";
import { listTrashEntries, readTrashEntry } from "../fs";
import { refreshTree } from "../fileOps";
import { clearTrash, purgeFromTrash, restoreFromTrash } from "../trash";
import { fsRev } from "../store/status";
import { workspace } from "../store/workspace";

/** 体积只用来帮用户认条目，精确到 KB 就够了。 */
function sizeOf(bytes: number): string {
  if (bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function timeOf(seconds: number): string {
  if (!seconds) return "";
  const date = new Date(seconds * 1000);
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${date.getMonth() + 1}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 悬停提示：删除时间 + 体积。侧栏只有 268px，这两项放不进正文。 */
function hintOf(entry: TrashEntry): string {
  const parts: string[] = [];
  if (entry.deletedAt) parts.push(t("notes.trash.deletedAt", { time: timeOf(entry.deletedAt) }));
  const size = sizeOf(entry.size);
  if (size) parts.push(size);
  return parts.join(" · ");
}

function TrashRow(props: { entry: TrashEntry; onPreview: (entry: TrashEntry) => void }) {
  return (
    <div class="ntrash__row" title={hintOf(props.entry)}>
      <div class="ntrash__main">
        <span class="ntrash__name">{props.entry.name}</span>
        {/* 第二行只留"从哪来"，时间和体积收进 title */}
        <span class="ntrash__meta">{props.entry.original}</span>
      </div>
      <div class="ntrash__actions">
        <button class="nbtn nbtn--tiny" onClick={() => props.onPreview(props.entry)}>
          {t("notes.trash.preview")}
        </button>
        <button class="nbtn nbtn--tiny" onClick={() => void restoreFromTrash(props.entry.path)}>
          {t("notes.trash.restore")}
        </button>
        <button
          class="icon-btn"
          title={t("notes.trash.purge")}
          aria-label={t("notes.trash.purge")}
          onClick={() => void purgeFromTrash(props.entry.path)}
        >
          <IconTrash size={13} />
        </button>
      </div>
    </div>
  );
}

/** 预览弹窗：只读，够确认"是不是这一篇"就行。 */
function TrashPreview(props: { entry: TrashEntry; onClose: () => void }) {
  const [text] = createResource(
    () => [workspace.vault, props.entry.path] as const,
    async ([root, entryPath]) => {
      if (!root) return "";
      try {
        return await readTrashEntry(root, entryPath);
      } catch {
        return t("notes.trash.unreadable");
      }
    },
  );

  // 侧栏同样是 overflow: hidden，预览要挂到 body 上
  return (
    <Portal>
      <div class="ndiff" onClick={props.onClose}>
        <div class="ndiff__panel" onClick={(event) => event.stopPropagation()}>
          <header class="ndiff__head">{props.entry.original}</header>
          <div class="ndiff__body">
            <div class="ndiff__col">
              <pre>{text() ?? ""}</pre>
            </div>
          </div>
          <footer class="ndiff__foot">
            <button class="nbtn nbtn--tiny" onClick={props.onClose}>
              {t("settings.close")}
            </button>
          </footer>
        </div>
      </div>
    </Portal>
  );
}

/** 回收站：删除的东西先落在这里，能看、能恢复、能彻底删。
 *  没有文件监听，所以和文件树一样按 `fsRev` 重读。 */
export function TrashPanel() {
  const [preview, setPreview] = createSignal<TrashEntry | null>(null);
  const [entries] = createResource(
    () => [workspace.vault, fsRev()] as const,
    async ([root]) => {
      if (!root) return [] as TrashEntry[];
      try {
        return await listTrashEntries(root);
      } catch {
        return [] as TrashEntry[];
      }
    },
  );

  return (
    <div class="ntrash">
      <div class="ntrash__head">
        <span class="ntrash__title">{t("notes.trash.title")}</span>
        <button
          class="icon-btn"
          title={t("notes.tree.refresh")}
          aria-label={t("notes.tree.refresh")}
          onClick={() => refreshTree()}
        >
          <IconRefresh size={14} />
        </button>
        <button
          class="nbtn nbtn--tiny"
          disabled={(entries() ?? []).length === 0}
          onClick={() => void clearTrash()}
        >
          {t("notes.trash.clear")}
        </button>
      </div>

      <Show
        when={(entries() ?? []).length > 0}
        fallback={
          <div class="nempty">
            <p class="nempty__title">{t("notes.trash.empty")}</p>
            <p class="nempty__hint">{t("notes.trash.hint")}</p>
          </div>
        }
      >
        <div class="ntrash__list">
          <For each={entries()}>{(entry) => <TrashRow entry={entry} onPreview={setPreview} />}</For>
        </div>
      </Show>

      <Show when={preview()}>
        {(entry) => <TrashPreview entry={entry()} onClose={() => setPreview(null)} />}
      </Show>
    </div>
  );
}
