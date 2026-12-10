import { For, Show, createEffect, createSignal, onCleanup, untrack } from "solid-js";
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
  type Source,
} from "./marketSource";
import { Pager } from "./Pager";
import { Segmented } from "../kit/core/Segmented";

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

  // 首次进入、换仓库、换搜索词：都回第一页重取
  createEffect(() => {
    topic();
    term();
    source();
    untrack(() => void go(1));
  });

  const pages = () => Math.max(1, Math.min(Math.ceil(total() / PAGE_SIZE), MAX_PAGE));
  return { items, total, page, pages, busy, failed, go };
}

/** 市场头部：标题、搜索、页码、刷新。 */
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
  const [term, setTerm] = createSignal("");
  const [source, setSource] = createSignal<Source>("topic");
  const market = useMarket(topic, term, source);
  const isInstalled = (item: MarketTheme) => props.installed.includes(item.target);

  // 每敲一个字就打一次接口会被限流，等 400ms
  let timer: ReturnType<typeof setTimeout> | undefined;
  const search = (value: string) => {
    clearTimeout(timer);
    timer = setTimeout(() => setTerm(value), 400);
  };
  onCleanup(() => clearTimeout(timer));

  return (
    <Show when={topic()}>
      <MarketHeader
        onSearch={search}
        source={source()}
        onSource={setSource}
        onRefresh={() => void market.go(market.page())}
        page={market.page()}
        pages={market.pages()}
        total={market.total()}
        failed={market.failed()}
      />
      <Show when={market.items().length === 0 && !market.busy() && !market.failed()}>
        <p class="art-hint">{t("theme.noMatch")}</p>
      </Show>
      <div style={CARD_GRID}>
        <For each={market.items()}>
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
