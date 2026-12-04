import { For, Show, createMemo } from "solid-js";
import { t } from "../../i18n";
import { briefOf, stem, titleOf } from "../index/lookup";
import { openPath } from "../links/open";
import { bookmarks, recent, removeBookmark } from "../store/bookmarks";

/** 书签与最近：两段列表，同一套行。
 *  书签是用户钉住的，最近是自动记的；分开列才不会让"最近"把书签顶下去。 */
export function BookmarksPane() {
  // 索引里已经找不到的（删掉/搬走的）不列：点进去只会报打开失败
  const recents = createMemo(() =>
    recent()
      .filter((path) => briefOf(path) !== null)
      .slice(0, 20),
  );

  return (
    <div class="npane">
      <p class="npane__lead">{t("notes.bookmarks.lead", { count: bookmarks().length })}</p>

      <Show
        when={bookmarks().length > 0}
        fallback={<p class="npane__empty">{t("notes.bookmarks.empty")}</p>}
      >
        <For each={bookmarks()}>
          {(item) => (
            <div class="nmark">
              <button
                class="nmark__main"
                title={item.path}
                onClick={() => void openPath(item.path, item.line ?? 1)}
              >
                <span class="nmark__name">{item.title || stem(item.path)}</span>
                <span class="nmark__path">{item.path}</span>
              </button>
              <button
                class="nmark__del"
                title={t("notes.bookmarks.remove")}
                aria-label={t("notes.bookmarks.remove")}
                onClick={() => removeBookmark(item.path, item.line)}
              >
                ×
              </button>
            </div>
          )}
        </For>
      </Show>

      <p class="npane__lead npane__lead--gap">{t("notes.bookmarks.recent")}</p>
      <Show
        when={recents().length > 0}
        fallback={<p class="npane__empty">{t("notes.bookmarks.noRecent")}</p>}
      >
        <For each={recents()}>
          {(path) => (
            <button class="nmark__recent" title={path} onClick={() => void openPath(path)}>
              <span class="nmark__name">{titleOf(path)}</span>
              <span class="nmark__path">{path}</span>
            </button>
          )}
        </For>
      </Show>
    </div>
  );
}
