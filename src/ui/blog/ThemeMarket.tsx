import {
  For,
  Show,
  createEffect,
  createResource,
  createSignal,
  onCleanup,
  onMount,
  untrack,
} from "solid-js";
import { listen } from "@tauri-apps/api/event";
import { t } from "../../i18n";
import { vault } from "../../app/vault";
import { openExternal, siteGitAvailable } from "../../ipc";
import type { JobEvent } from "../../ipc";
import { Button } from "../kit/core/Button";
import { Input } from "../kit/core/Input";
import { Segmented } from "../kit/core/Segmented";
import { CARD_GRID } from "./cardStyles";
import { MarketCard } from "./MarketCard";
import {
  MAX_PAGE,
  PAGE_SIZE,
  TTL,
  fetchPage,
  readCache,
  topicOf,
  writeCache,
  type MarketTheme,
  type Source,
} from "./marketSource";
import { Pager } from "./Pager";

/** 当前页的条目、总数、页码。翻页时整页替换，不做追加。
 *
 *  搜索走服务端：`term` 变了就回第一页重新问 GitHub，
 *  所以「命中多少就多少页」，不会把没命中的页也翻一遍。 */
function useMarket(topic: () => string, term: () => string, source: () => Source) {
  const [items, setItems] = createSignal<MarketTheme[]>([]);
  const [total, setTotal] = createSignal(0);
  const [page, setPage] = createSignal(1);
  const [busy, setBusy] = createSignal(false);
  const [failed, setFailed] = createSignal(false);

  const go = async (next: number) => {
    if (!topic() || busy()) return;
    setFailed(false);

    // 看过的页直接给缓存，翻回来不该再打接口
    const cached = readCache(topic(), next, term(), source());
    if (cached && Date.now() - cached.at < TTL) {
      setItems(cached.items);
      setTotal(cached.total);
      setPage(next);
      return;
    }

    setBusy(true);
    try {
      const result = await fetchPage(topic(), next, term(), source());
      setItems(result.items);
      setTotal(result.total);
      setPage(next);
      writeCache(topic(), term(), source(), {
        at: Date.now(),
        items: result.items,
        total: result.total,
        page: next,
      });
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };

  // 首次进入、换仓库、换搜索词、换来源：都回第一页重取
  createEffect(() => {
    topic();
    term();
    source();
    untrack(() => void go(1));
  });

  const pages = () => Math.max(1, Math.min(Math.ceil(total() / PAGE_SIZE), MAX_PAGE));
  return { items, total, page, pages, busy, failed, go };
}

/** 安装进度是一条全局事件流，卡片按任务 id 各取所需。 */
function useInstallFeed() {
  const [event, setEvent] = createSignal<JobEvent | null>(null);
  onMount(() => {
    let unlisten: (() => void) | undefined;
    void listen<JobEvent>("theme://install", (payload) => setEvent(payload.payload)).then((off) => {
      unlisten = off;
    });
    onCleanup(() => unlisten?.());
  });
  return event;
}

/** 搜索框：每敲一个字就打一次接口会被限流，等 400ms。 */
function useDebouncedTerm() {
  const [term, setTerm] = createSignal("");
  let timer: ReturnType<typeof setTimeout> | undefined;
  const search = (value: string) => {
    clearTimeout(timer);
    timer = setTimeout(() => setTerm(value), 400);
  };
  onCleanup(() => clearTimeout(timer));
  return { term, search };
}

/** 市场头部：标题、来源、搜索、页码、刷新。 */
function MarketHeader(props: {
  onSearch: (value: string) => void;
  onRefresh: () => void;
  source: Source;
  onSource: (next: Source) => void;
  page: number;
  pages: number;
  total: number;
  failed: boolean;
}) {
  return (
    <>
      <div class="art-group">
        <span>▾</span>
        <span class="art-title">{t("theme.market")}</span>
        <span class="art-meta">{t("theme.sortedByStars")}</span>
      </div>
      <div class="art-new">
        <Segmented
          size="sm"
          value={props.source}
          label={t("theme.source")}
          title={t("theme.sourceHint")}
          options={[
            { id: "topic", label: t("theme.sourceTopic") },
            { id: "extra", label: t("theme.sourceExtra") },
          ]}
          onPick={props.onSource}
        />
      </div>
      <div class="art-new">
        <Input
          size="sm"
          class="art-new__input"
          placeholder={t("theme.search")}
          onInput={props.onSearch}
        />
        <Button size="sm" appearance="bare" onClick={props.onRefresh}>
          {t("theme.refresh")}
        </Button>
      </div>
      <p class="art-hint">
        {props.failed
          ? t("theme.needNetwork")
          : `${t("theme.pageOf", { page: String(props.page), pages: String(props.pages) })} · ${t("theme.total", { total: String(props.total) })}`}
      </p>
    </>
  );
}

/** 主题市场：按 topic 分页拉取，一页 30 条。 */
export function ThemeMarket(props: { root: string; installed: string[]; onInstalled: () => void }) {
  const framework = () => vault()?.site?.id ?? "";
  const topic = () => topicOf(framework());

  const [source, setSource] = createSignal<Source>("topic");
  const { term, search } = useDebouncedTerm();
  const market = useMarket(topic, term, source);
  const event = useInstallFeed();
  const [gitOk] = createResource(() => siteGitAvailable());
  const isInstalled = (item: MarketTheme) => props.installed.includes(item.target);

  return (
    <Show when={topic()}>
      <MarketHeader
        onSearch={search}
        onRefresh={() => void market.go(market.page())}
        source={source()}
        onSource={setSource}
        page={market.page()}
        pages={market.pages()}
        total={market.total()}
        failed={market.failed()}
      />
      <Show when={gitOk() === false}>
        <div class="art-new">
          <span class="art-hint">{t("theme.gitMissing")}</span>
          <Button
            size="sm"
            appearance="bare"
            onClick={() => void openExternal("https://git-scm.com/downloads")}
          >
            {t("theme.gitGet")}
          </Button>
        </div>
      </Show>
      <Show when={market.items().length === 0 && !market.busy() && !market.failed()}>
        <p class="empty-state">{t("theme.noMatch")}</p>
      </Show>
      <div style={CARD_GRID}>
        <For each={market.items()}>
          {(theme) => (
            <MarketCard
              root={props.root}
              theme={theme}
              installed={isInstalled(theme)}
              gitOk={gitOk() !== false}
              event={event}
              onInstalled={props.onInstalled}
            />
          )}
        </For>
      </div>
      <Pager
        page={market.page()}
        pages={market.pages()}
        busy={market.busy()}
        onPick={(next) => void market.go(next)}
      />
    </Show>
  );
}
