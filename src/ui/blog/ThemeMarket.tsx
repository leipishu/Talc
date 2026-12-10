import { For, Show, createMemo, createResource, createSignal } from "solid-js";
import { locale, t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import { fsRev, showToast } from "../../app/store";
import { openExternal, siteMarket, siteThemeInstall, type MarketTheme } from "../../ipc";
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

/** 在线索引：仓库里的同一份 JSON。断网时回落到打包进去的那份。 */
const ONLINE_INDEX =
  "https://raw.githubusercontent.com/leipishu/Talc/main/src-tauri/crates/talc-site/data/themes.json";

const REASON: Record<string, MessageKey> = {
  exists: "theme.exists",
  no_git: "theme.noGit",
  clone_failed: "theme.installFailed",
};

function previewOf(repo: string): string | undefined {
  const rest = repo.startsWith("https://github.com/")
    ? repo.slice("https://github.com/".length)
    : "";
  const [owner, name] = rest.split("/");
  return owner && name ? `https://opengraph.githubassets.com/1/${owner}/${name}` : undefined;
}

async function fetchOnline(): Promise<MarketTheme[] | null> {
  try {
    const response = await fetch(ONLINE_INDEX, { cache: "no-cache" });
    if (!response.ok) return null;
    const data = (await response.json()) as { themes?: MarketTheme[] };
    if (!Array.isArray(data.themes) || data.themes.length === 0) return null;
    return data.themes.map((item) => ({
      ...item,
      preview: item.preview ?? previewOf(item.repo) ?? null,
    }));
  } catch {
    // 断网、仓库改名：都只是「用打包的那份」，不打扰用户
    return null;
  }
}

/** 一张市场卡片：宣传图、名称、许可证、摘要、安装。 */
function MarketCard(props: {
  root: string;
  theme: MarketTheme;
  installed: boolean;
  onInstalled: () => void;
}) {
  const [busy, setBusy] = createSignal(false);
  const [noShot, setNoShot] = createSignal(false);
  const summary = () => (locale() === "zh-CN" ? props.theme.summary : props.theme.summary_en);

  const install = async () => {
    setBusy(true);
    try {
      const result = await siteThemeInstall(props.root, props.theme.repo, props.theme.target);
      if (result.applied) {
        showToast(t("theme.installDone"));
        props.onInstalled();
      } else {
        showToast(t(REASON[result.reason ?? ""] ?? "theme.installFailed"));
      }
    } catch {
      showToast(t("theme.installFailed"));
    }
    setBusy(false);
  };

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
      <div style={CARD_NOTE}>{summary()}</div>
      <div style={CARD_FOOT}>
        <Button size="sm" disabled={busy() || props.installed} onClick={() => void install()}>
          {props.installed ? t("theme.installed") : t("theme.install")}
        </Button>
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

/** 主题市场：优先在线索引，拿不到就用打包的那份。
 *
 *  宣传图走 GitHub 的仓库预览图（`opengraph.githubassets.com`），不用猜分支和
 *  截图文件名；加载失败就整块不显示，卡片自己撑住。 */
export function ThemeMarket(props: { root: string; installed: string[]; onInstalled: () => void }) {
  const [online] = createResource(
    () => props.root,
    () => fetchOnline(),
  );
  const [bundled] = createResource(
    () => [props.root, fsRev()] as const,
    ([path]) => siteMarket(path),
  );
  const [query, setQuery] = createSignal("");

  const list = createMemo(() => online() ?? bundled() ?? []);
  const visible = createMemo(() => {
    const needle = query().trim().toLowerCase();
    if (!needle) return list();
    return list().filter((item) =>
      [item.name, item.summary, item.summary_en, item.license]
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  });
  const isInstalled = (item: MarketTheme) => props.installed.includes(item.target);

  return (
    <Show when={list().length > 0} fallback={null}>
      <div class="art-group">
        <span>▾</span>
        <span class="art-title">{t("theme.market")}</span>
        <span class="art-meta">
          {online() ? t("theme.sourceOnline") : t("theme.sourceBundled")}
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
