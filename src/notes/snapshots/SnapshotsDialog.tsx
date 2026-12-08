import { For, Show } from "solid-js";
import { Portal } from "solid-js/web";
import { showToast } from "../../app/store";
import { t } from "../../i18n";
import type { Snapshot } from "../../ipc/notes";
import { restoreVersion } from "./restore";
import { useSnapshots } from "./useSnapshots";
import { Button } from "../../ui/kit/core/Button";

/** 历史版本：列出、预览、回滚。
 *
 *  回滚本身在 `restore.ts`：它要碰编辑器与写盘，放在这里会让
 *  "读快照"和"写回正文"两件事缠在同一个组件里。 */

function timeOf(seconds: number): string {
  const date = new Date(seconds * 1000);
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${date.getMonth() + 1}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function sizeOf(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function SnapshotList(props: {
  rows: Snapshot[];
  selected: number | null;
  onPick: (id: number) => void;
}) {
  return (
    <div class="ndiff__col nsnap__list">
      <h4>{t("notes.snapshots.count", { count: props.rows.length })}</h4>
      <Show
        when={props.rows.length > 0}
        fallback={
          <div class="nempty">
            <p class="nempty__title">{t("notes.snapshots.empty")}</p>
            <p class="nempty__hint">{t("notes.snapshots.emptyHint")}</p>
          </div>
        }
      >
        <For each={props.rows}>
          {(item) => (
            <button
              class="nsnap__row"
              classList={{ "is-on": props.selected === item.id }}
              onClick={() => props.onPick(item.id)}
            >
              <span>{timeOf(item.at)}</span>
              <em>{sizeOf(item.size)}</em>
            </button>
          )}
        </For>
      </Show>
    </div>
  );
}

export function SnapshotsDialog(props: { path: string; onClose: () => void }) {
  const { rows, text, selected, setSelected } = useSnapshots(() => props.path);

  const restore = async (): Promise<void> => {
    const content = text();
    if (selected() === null || content === undefined) return;
    const outcome = await restoreVersion(props.path, content);
    if (outcome === "dirty") showToast(t("notes.snapshots.dirty"));
    else if (outcome === "loaded") showToast(t("notes.snapshots.done"));
    else if (outcome === "rolledBack") showToast(t("notes.snapshots.rolledBack"));
    if (outcome === "loaded" || outcome === "rolledBack") props.onClose();
  };

  return (
    <Portal>
      <div class="ndiff" onClick={props.onClose}>
        <div class="ndiff__panel" onClick={(event) => event.stopPropagation()}>
          <header class="ndiff__head">{t("notes.snapshots.title")}</header>

          <div class="ndiff__body">
            <SnapshotList rows={rows()} selected={selected()} onPick={setSelected} />
            <div class="ndiff__col">
              <h4>{t("notes.snapshots.preview")}</h4>
              <pre>{selected() === null ? t("notes.snapshots.pick") : (text() ?? "")}</pre>
            </div>
          </div>

          <footer class="ndiff__foot">
            <Button size="sm" onClick={props.onClose}>
              {t("settings.close")}
            </Button>
            <Button
              size="sm"
              tone="accent"
              disabled={selected() === null}
              onClick={() => void restore()}
            >
              {t("notes.snapshots.restore")}
            </Button>
          </footer>
        </div>
      </div>
    </Portal>
  );
}
