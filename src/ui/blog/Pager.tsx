import { For } from "solid-js";
import { t } from "../../i18n";
import { Button } from "../kit/core/Button";
import { GAP, pageWindow } from "./pagerWindow";

/** 翻页条：上一页 / 页码 / 下一页。
 *
 *  不做「加载更多」：主题有上千个，追加式列表会越滚越长，
 *  也没法回到第 3 页。分页能随时跳，滚动位置也稳定。 */
export function Pager(props: {
  page: number;
  pages: number;
  busy?: boolean;
  onPick: (page: number) => void;
}) {
  const go = (next: number) => {
    if (next < 1 || next > props.pages || next === props.page) return;
    props.onPick(next);
  };

  return (
    <div class="art-new">
      <Button
        size="sm"
        appearance="bare"
        disabled={props.busy || props.page <= 1}
        onClick={() => go(props.page - 1)}
      >
        {t("theme.prev")}
      </Button>
      <For each={pageWindow(props.page, props.pages)}>
        {(item) =>
          item === GAP ? (
            <span class="art-meta">…</span>
          ) : (
            <Button
              size="sm"
              appearance="bare"
              on={item === props.page}
              disabled={props.busy}
              onClick={() => go(item)}
            >
              {String(item)}
            </Button>
          )
        }
      </For>
      <Button
        size="sm"
        appearance="bare"
        disabled={props.busy || props.page >= props.pages}
        onClick={() => go(props.page + 1)}
      >
        {t("theme.next")}
      </Button>
    </div>
  );
}
