import { For, Show, createResource, createSignal } from "solid-js";
import { locale, t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import { fsRev, showToast } from "../../app/store";
import { openExternal, siteMarket, siteThemeInstall, type MarketTheme } from "../../ipc";
import { Button } from "../kit/core/Button";

/** 安装失败的原因码 → 文案键。 */
const REASON: Record<string, string> = {
  exists: "theme.exists",
  no_git: "theme.noGit",
  clone_failed: "theme.installFailed",
};

/** 一条市场条目：名称、许可证、摘要、安装与演示。
 *
 *  摘要有中英两份，按当前语言取：市场条目是数据，不塞进 i18n 词典。 */
function MarketRow(props: { root: string; theme: MarketTheme; onInstalled: () => void }) {
  const [busy, setBusy] = createSignal(false);
  const summary = () => (locale() === "zh-CN" ? props.theme.summary : props.theme.summary_en);

  const install = async () => {
    setBusy(true);
    try {
      const result = await siteThemeInstall(props.root, props.theme.id);
      if (result.applied) {
        showToast(t("theme.installDone"));
        props.onInstalled();
      } else {
        const key = REASON[result.reason ?? ""] ?? "theme.installFailed";
        showToast(t(key as MessageKey));
      }
    } catch {
      showToast(t("theme.installFailed"));
    }
    setBusy(false);
  };

  return (
    <div>
      <div class="site__row">
        <span title={props.theme.repo}>{props.theme.name}</span>
        <b>{props.theme.installed ? t("theme.installed") : props.theme.license}</b>
      </div>
      <div class="art-hint">
        <div>{summary()}</div>
        <Button
          size="sm"
          appearance="bare"
          disabled={busy() || props.theme.installed}
          onClick={() => void install()}
        >
          {t("theme.install")}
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

/** 市场：默认收起，点开才拉列表。
 *
 *  索引是打包进二进制的 JSON，断网也能看；装才需要网络与 git。 */
export function ThemeMarket(props: { root: string; onInstalled: () => void }) {
  const [open, setOpen] = createSignal(false);
  const [themes] = createResource(
    () => [props.root, fsRev()] as const,
    ([path]) => siteMarket(path),
  );

  return (
    <Show when={themes()?.length} fallback={null}>
      <div class="art-new">
        <Button size="sm" appearance="ghost" on={open()} onClick={() => setOpen(!open())}>
          {t("theme.market")}
        </Button>
      </div>
      <Show when={open()}>
        <div class="site">
          <For each={themes()}>
            {(theme) => (
              <MarketRow root={props.root} theme={theme} onInstalled={props.onInstalled} />
            )}
          </For>
        </div>
      </Show>
    </Show>
  );
}
