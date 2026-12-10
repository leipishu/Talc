import { For, Show, createEffect, createMemo, createSignal, onMount } from "solid-js";
import { t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import { showToast } from "../../app/store";
import { vault } from "../../app/vault";
import { openExternal, siteThemeInstall } from "../../ipc";
import { Button } from "../kit/core/Button";
import { Input } from "../kit/core/Input";
import {
  CARD,
  CARD_FOOT,
  CARD_GRID,
  CARD_HEAD,
  CARD_NOTE,
  CARD_RISK,
  CARD_SHOT,
  CARD_TITLE,
} from "./cardStyles";
import {
  MAX_PAGE,
  PAGE_SIZE,
  TTL,
  fetchPage,
  readCache,
  topicOf,
  writeCache,
  type MarketTheme,
} from "./marketSource";
import { Pager } from "./Pager";

/** 安装动作：一个异步调用 + 一个忙碌位，和渲染分开。 */
function useInstall(root: string, theme: MarketTheme, onInstalled: () => void) {
  const [busy, setBusy] = createSignal(false);

  const install = async () => {
    setBusy(true);
    try {
      const result = await siteThemeInstall(root, theme.repo, theme.target);
      if (result.applied) {
        showToast(t("theme.installDone"));
        onInstalled();
      } else {
        const reason: MessageKey =
          result.reason === "no_git"
            ? "theme.noGit"
            : result.reason === "exists"
              ? "theme.exists"
              : "theme.installFailed";
        showToast(t(reason));
      }
    } catch {
      showToast(t("theme.installFailed"));
    }
    setBusy(false);
  };

  return { busy, install };
}

/** 一张市场卡片：宣传图、名称、许可证、摘要、星数、安装。 */
function MarketCard(props: {
  root: string;
  theme: MarketTheme;
  installed: boolean;
  onInstalled: () => void;
}) {
  const [noShot, setNoShot] = createSignal(false);
  const action = useInstall(props.root, props.theme, props.onInstalled);

  return (
    <div style={CARD}>
      <Show when={props.theme.preview && !noShot()}>
        <img
          src={props.theme.preview ?? ""}
          alt=""
          loading="lazy"
          decoding="async"
          style={CARD_SHOT}
          onError={() => setNoShot(true)}
        />
      </Show>
      <div style={CARD_HEAD}>
        <span style={CARD_TITLE} title={props.theme.repo}>
          {props.theme.name}
        </span>
        <span style={CARD_RISK}>{props.theme.license}</span>
      </div>
      <Show when={props.theme.summary}>
        <div style={CARD_NOTE}>{props.theme.summary}</div>
      </Show>
      <div style={CARD_FOOT}>
        <Button
          size="sm"
          disabled={action.busy() || props.installed}
          onClick={() => void action.install()}
        >
          {props.installed ? t("theme.installed") : t("theme.install")}
        </Button>
        <span>{`★ ${props.theme.stars}`}</span>
        <Show when={props.theme.demo}>
          {(demo) => (
            <Button size="sm" appearance="bare" onClick={() => void openExternal(demo())}>
              {t("theme.demo")}
            </Button>
          )}
        </Show>
        <Button
          size="sm"
          appearance="bare"
          title={props.theme.repo}
          onClick={() => void openExternal(props.theme.repo)}
        >
          {t("theme.github")}
        </Button>
      </div>
    </div>
  );
}

/** 当前页的条目、总数、页码。翻页时整页替换，不做追加。 */
function useMarket(topic: () => string) {
  const [items, setItems] = createSignal<MarketTheme[]>([]);
  const [total, setTotal] = createSignal(0);
  const [page, setPage] = createSignal(1);
  const [busy, setBusy] = createSignal(false);
  const [failed, setFailed] = createSignal(false);

  const go = async (next: number) => {
    if (!topic() || busy()) return;
    setFailed(false);

    // 看过的页直接给缓存，翻回来不该再打接口
    const cached = readCache(topic(), next);
    if (cached && Date.now() - cached.at < TTL) {
      setItems(cached.items);
      setTotal(cached.total);
      setPage(next);
      return;
    }

    setBusy(true);
    try {
      const result = await fetchPage(topic(), next);
      setItems(result.items);
      setTotal(result.total);
      setPage(next);
      writeCache(topic(), {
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

  onMount(() => void go(1));
  // 换仓库（框架变了）就回第一页
  createEffect((previous?: string) => {
    const now = topic();
    if (previous && previous !== now) void go(1);
    return now;
  });

  const pages = () => Math.max(1, Math.min(Math.ceil(total() / PAGE_SIZE), MAX_PAGE));
  return { items, total, page, pages, busy, failed, go };
}

/** 市场头部：标题、搜索、页码、刷新。 */
function MarketHeader(props: {
  onSearch: (value: string) => void;
  onRefresh: () => void;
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
        <Input
          size="sm"
          class="art-new__input"
          placeholder={t("theme.searchLoaded")}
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
  const market = useMarket(topic);
  const [query, setQuery] = createSignal("");

  const visible = createMemo(() => {
    const needle = query().trim().toLowerCase();
    if (!needle) return market.items();
    return market
      .items()
      .filter((item) =>
        [item.name, item.summary, item.repo].join(" ").toLowerCase().includes(needle),
      );
  });
  const isInstalled = (item: MarketTheme) => props.installed.includes(item.target);

  return (
    <Show when={topic()}>
      <MarketHeader
        onSearch={setQuery}
        onRefresh={() => void market.go(market.page())}
        page={market.page()}
        pages={market.pages()}
        total={market.total()}
        failed={market.failed()}
      />
      <div style={CARD_GRID}>
        <For each={visible()}>
          {(theme) => (
            <MarketCard
              root={props.root}
              theme={theme}
              installed={isInstalled(theme)}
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
