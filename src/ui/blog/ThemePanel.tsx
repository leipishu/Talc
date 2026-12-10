import { For, Show, createResource, createSignal } from "solid-js";
import { t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import { fsRev, showToast } from "../../app/store";
import {
  revealPath,
  siteThemeRemove,
  siteThemeSwitch,
  siteThemeUpdate,
  siteThemes,
  type ThemeInfo,
} from "../../ipc";
import { Button } from "../kit/core/Button";
import { ThemeMarket } from "./ThemeMarket";

/** 说明是 i18n 键，不是文案：Rust 侧只给键名。 */
const tr = (key: string) => t(key as MessageKey);

function join(root: string, relative: string): string {
  const separator = root.endsWith("/") || root.endsWith("\\") ? "" : "/";
  return `${root}${separator}${relative}`;
}

/** 换与删的动作：两个异步调用、一个忙碌位，和渲染分开。 */
function useThemeActions(root: string, theme: ThemeInfo, onChanged: () => void) {
  const [busy, setBusy] = createSignal(false);

  const use = async () => {
    setBusy(true);
    try {
      const result = await siteThemeSwitch(root, theme.name);
      showToast(result.applied ? t("theme.switched") : t("site.patchRefused"));
      if (result.applied) onChanged();
    } catch {
      showToast(t("site.patchRefused"));
    }
    setBusy(false);
  };

  const remove = async () => {
    if (!window.confirm(t("theme.confirmRemove"))) return;
    setBusy(true);
    try {
      await siteThemeRemove(root, theme.name);
      showToast(t("theme.removed"));
      onChanged();
    } catch {
      showToast(t("site.patchRefused"));
    }
    setBusy(false);
  };

  const update = async () => {
    setBusy(true);
    try {
      const result = await siteThemeUpdate(root, theme.name);
      if (result.applied) {
        showToast(t("theme.updated"));
      } else {
        showToast(t(result.reason === "not_git" ? "theme.notGit" : "theme.updateFailed"));
      }
    } catch {
      showToast(t("theme.updateFailed"));
    }
    setBusy(false);
  };

  return { busy, use, remove, update };
}

/** 展开后的动作：启用 / 删除 / 打开目录，外加许可证与来源说明。 */
function ThemeActions(props: { root: string; theme: ThemeInfo; onChanged: () => void }) {
  const actions = useThemeActions(props.root, props.theme, props.onChanged);

  return (
    <div class="art-hint">
      <Show when={props.theme.license}>
        {(license) => (
          <div>
            {t("theme.license")}：{license()}
          </div>
        )}
      </Show>
      <Show when={props.theme.note}>{(note) => <div>{tr(note())}</div>}</Show>
      <Button
        size="sm"
        appearance="bare"
        disabled={actions.busy() || props.theme.current || props.theme.source === "code"}
        onClick={() => void actions.use()}
      >
        {t("theme.use")}
      </Button>
      <Button
        size="sm"
        appearance="bare"
        tone="danger"
        disabled={actions.busy() || !props.theme.removable}
        onClick={() => void actions.remove()}
      >
        {t("theme.remove")}
      </Button>
      <Button
        size="sm"
        appearance="bare"
        disabled={actions.busy() || props.theme.source !== "folder"}
        onClick={() => void actions.update()}
      >
        {t("theme.update")}
      </Button>
      <Button
        size="sm"
        appearance="bare"
        onClick={() => void revealPath(join(props.root, props.theme.path))}
      >
        {t("theme.reveal")}
      </Button>
    </div>
  );
}

/** 一条主题：点开才给动作，默认只显示名字与状态。 */
function ThemeRow(props: { root: string; theme: ThemeInfo; onChanged: () => void }) {
  const [open, setOpen] = createSignal(false);

  return (
    <div>
      <div
        class="site__row"
        role="button"
        tabIndex={0}
        aria-expanded={open()}
        style={{ cursor: "pointer" }}
        onClick={() => setOpen(!open())}
      >
        <span title={props.theme.name}>{props.theme.name}</span>
        <b>{props.theme.current ? t("theme.current") : ""}</b>
      </div>
      <Show when={open()}>
        <ThemeActions root={props.root} theme={props.theme} onChanged={props.onChanged} />
      </Show>
    </div>
  );
}

/** 主题页签：已装的主题、当前用的是哪个、换与删。
 *
 *  市场（装新主题）在 M2：它需要索引与依赖探测，和「管理已有」不是一件事。 */
export function ThemePanel(props: { root: string }) {
  const [themes, { refetch }] = createResource(
    () => [props.root, fsRev()] as const,
    ([path]) => siteThemes(path),
  );

  const changed = () => void refetch();

  return (
    <>
      <Show when={themes()?.length} fallback={<p class="art-hint">{t("theme.empty")}</p>}>
        <div class="site">
          <For each={themes()}>
            {(theme) => <ThemeRow root={props.root} theme={theme} onChanged={changed} />}
          </For>
        </div>
      </Show>
      <ThemeMarket root={props.root} onInstalled={changed} />
    </>
  );
}
