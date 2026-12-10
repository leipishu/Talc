import { For, Show, createMemo, createResource, createSignal } from "solid-js";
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

/** 主题从 GitHub 的仓库搜索来，应用里不存任何清单。
 *
 *  每个框架一个 topic（`hugo-theme` / `hexo-theme`），按 star 排序取前 40 条。
 *  未鉴权的搜索接口是 10 次/分钟，所以结果缓存 24 小时：打开面板不该每次都打接口。 */
const TOPICS: Record<string, string> = {
  hugo: "hugo-theme",
  hexo: "hexo-theme",
  docusaurus: "docusaurus-theme",
  astro: "astro-theme",
};

const TTL = 24 * 60 * 60 * 1000;

export interface MarketTheme {
  id: string;
  name: string;
  repo: string;
  demo: string | null;
  license: string;
  summary: string;
  target: string;
  preview: string | null;
  stars: number;
}

interface GhRepo {
  full_name: string;
  name: string;
  description: string | null;
  html_url: string;
  homepage: string | null;
  stargazers_count: number;
  license: { spdx_id: string | null } | null;
}

interface Cache {
  at: number;
  items: MarketTheme[];
}

function cacheKey(topic: string): string {
  return `talc.market.v1.${topic}`;
}

function readCache(topic: string): Cache | null {
  try {
    const raw = localStorage.getItem(cacheKey(topic));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Cache;
    return Array.isArray(parsed.items) ? parsed : null;
  } catch {
    return null;
  }
}

function writeCache(topic: string, items: MarketTheme[]): void {
  try {
    localStorage.setItem(cacheKey(topic), JSON.stringify({ at: Date.now(), items }));
  } catch {
    // 存不下就算了，下次重新取
  }
}

function toTheme(repo: GhRepo): MarketTheme | null {
  // 目录名要能安全落盘：只接受字母数字和 - _ .
  if (!/^[A-Za-z0-9._-]+$/.test(repo.name)) return null;
  return {
    id: repo.full_name,
    name: repo.name,
    repo: repo.html_url,
    demo: repo.homepage?.startsWith("http") ? repo.homepage : null,
    license: repo.license?.spdx_id ?? "—",
    summary: repo.description ?? "",
    target: `themes/${repo.name}`,
    preview: `https://opengraph.githubassets.com/1/${repo.full_name}`,
    stars: repo.stargazers_count,
  };
}

/** 拿一份主题清单：先看缓存，过期或没有就去问 GitHub。 */
async function loadThemes(framework: string): Promise<MarketTheme[]> {
  const topic = TOPICS[framework];
  if (!topic) return [];

  const cached = readCache(topic);
  if (cached && Date.now() - cached.at < TTL) return cached.items;

  try {
    const response = await fetch(
      `https://api.github.com/search/repositories?q=topic:${topic}&sort=stars&order=desc&per_page=40`,
      { headers: { Accept: "application/vnd.github+json" } },
    );
    if (!response.ok) throw new Error(response.status === 403 ? "rate_limited" : "http");

    const data = (await response.json()) as { items?: GhRepo[] };
    const items = (data.items ?? []).map(toTheme).filter((item): item is MarketTheme => !!item);
    if (items.length > 0) writeCache(topic, items);
    return items;
  } catch (error) {
    // 断网或限流：有旧缓存就用旧的，没有就把错误抛给界面
    if (cached) return cached.items;
    throw error;
  }
}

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
      </div>
    </div>
  );
}

/** 主题市场：按当前框架去 GitHub 搜 `topic:*`，结果缓存一天。 */
export function ThemeMarket(props: { root: string; installed: string[]; onInstalled: () => void }) {
  const framework = () => vault()?.site?.id ?? "";
  const [themes, { refetch }] = createResource(framework, (id) => loadThemes(id));
  const [query, setQuery] = createSignal("");

  const visible = createMemo(() => {
    const list = themes() ?? [];
    const needle = query().trim().toLowerCase();
    if (!needle) return list;
    return list.filter((item) =>
      [item.name, item.summary, item.repo].join(" ").toLowerCase().includes(needle),
    );
  });
  const isInstalled = (item: MarketTheme) => props.installed.includes(item.target);

  return (
    <Show
      when={themes()?.length}
      fallback={
        <p class="art-hint">{themes.error ? t("theme.needNetwork") : t("theme.marketEmpty")}</p>
      }
    >
      <div class="art-group">
        <span>▾</span>
        <span class="art-title">{t("theme.market")}</span>
        <span class="art-meta">
          <Button size="sm" appearance="bare" onClick={() => void refetch()}>
            {t("theme.refresh")}
          </Button>
        </span>
      </div>
      <div class="art-new">
        <Input
          size="sm"
          class="art-new__input"
          placeholder={t("theme.search")}
          onInput={setQuery}
        />
      </div>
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
    </Show>
  );
}
