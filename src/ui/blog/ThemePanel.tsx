import { For, Show, createResource, createSignal, onCleanup, onMount } from "solid-js";
import { listen } from "@tauri-apps/api/event";
import { t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import { fsRev, showToast } from "../../app/store";
import { errorText } from "../../notes/errors";
import {
  revealPath,
  siteThemeRemove,
  siteThemeSwitch,
  siteThemeUpdate,
  siteThemes,
  type ThemeInfo,
} from "../../ipc";
import { Button } from "../kit/core/Button";
import {
  CARD,
  CARD_FOOT,
  CARD_GRID,
  CARD_HEAD,
  CARD_NOTE,
  CARD_RISK,
  CARD_TITLE,
} from "./cardStyles";
import { ThemeMarket } from "./ThemeMarket";

/** 说明是 i18n 键，不是文案：Rust 侧只给键名。 */
const tr = (key: string) => t(key as MessageKey);

function join(root: string, relative: string): string {
  const separator = root.endsWith("/") || root.endsWith("\\") ? "" : "/";
  return `${root}${separator}${relative}`;
}

/** 换、删、更新：三个异步动作与一个忙碌位。 */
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
    } catch (error) {
      // 别把删除失败说成「这个键不能改」：把真实原因带出来
      showToast(t("theme.removeFailed", { reason: errorText(error) }));
    }
    setBusy(false);
  };

  const update = async () => {
    setBusy(true);
    try {
      const result = await siteThemeUpdate(root, theme.name);
      if (result.job) {
        // `git pull` 也在后台跑，结果看事件
        showToast(t("theme.updating"));
      } else {
        showToast(
          result.applied
            ? t("theme.updated")
            : t(result.reason === "not_git" ? "theme.notGit" : "theme.updateFailed"),
        );
      }
    } catch {
      showToast(t("theme.updateFailed"));
    }
    setBusy(false);
  };

  return { busy, use, remove, update };
}

/** 卡片底部的四个动作。 */
function CardButtons(props: {
  root: string;
  theme: ThemeInfo;
  actions: ReturnType<typeof useThemeActions>;
}) {
  const busy = () => props.actions.busy();
  return (
    <div style={CARD_FOOT}>
      <Button
        size="sm"
        disabled={
          busy() || props.theme.current || props.theme.source === "code" || !props.theme.ready
        }
        onClick={() => void props.actions.use()}
      >
        {t("theme.use")}
      </Button>
      <Button
        size="sm"
        appearance="bare"
        disabled={busy() || props.theme.source !== "folder"}
        onClick={() => void props.actions.update()}
      >
        {t("theme.update")}
      </Button>
      <Button
        size="sm"
        appearance="bare"
        tone="danger"
        disabled={busy() || !props.theme.removable}
        onClick={() => void props.actions.remove()}
      >
        {t("theme.remove")}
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

/** 一张已装主题的卡片：名字、状态、许可证、动作。 */
function ThemeCard(props: { root: string; theme: ThemeInfo; onChanged: () => void }) {
  const actions = useThemeActions(props.root, props.theme, props.onChanged);

  return (
    <div style={CARD}>
      <div style={CARD_HEAD}>
        <span style={CARD_TITLE} title={props.theme.path}>
          {props.theme.name}
        </span>
        <Show when={props.theme.current}>
          <span style={CARD_RISK}>{t("theme.current")}</span>
        </Show>
        <Show when={!props.theme.ready}>
          <span style={CARD_RISK}>{t("theme.incomplete")}</span>
        </Show>
      </div>
      <Show when={props.theme.note}>{(note) => <div style={CARD_NOTE}>{tr(note())}</div>}</Show>
      <Show when={props.theme.license}>
        {(license) => (
          <div style={CARD_NOTE}>
            {t("theme.license")}：{license()}
          </div>
        )}
      </Show>
      <CardButtons root={props.root} theme={props.theme} actions={actions} />
    </div>
  );
}

/** 主题页签：已装的主题在上，市场在下。
 *
 *  「已装」与「可装」是两件事，分成两段而不是混在一个列表里。 */
export function ThemePanel(props: { root: string }) {
  const [themes, { refetch }] = createResource(
    () => [props.root, fsRev()] as const,
    ([path]) => siteThemes(path),
  );
  const changed = () => void refetch();
  // 装到一半的目录不算「已安装」：市场里仍然给「安装」，点了会清掉重来
  const installed = () => (themes() ?? []).filter((item) => item.ready).map((item) => item.path);

  // 后台任务结束时刷新列表：安装成功会多出一个主题，更新成功版本变了
  onMount(() => {
    let unlisten: (() => void) | undefined;
    void listen<{ state: string }>("theme://install", (event) => {
      if (event.payload.state === "done") changed();
    }).then((off) => {
      unlisten = off;
    });
    onCleanup(() => unlisten?.());
  });

  return (
    <>
      <Show when={themes()?.length} fallback={<p class="empty-state">{t("theme.empty")}</p>}>
        <div style={CARD_GRID}>
          <For each={themes()}>
            {(theme) => <ThemeCard root={props.root} theme={theme} onChanged={changed} />}
          </For>
        </div>
      </Show>
      <ThemeMarket root={props.root} installed={installed()} onInstalled={changed} />
    </>
  );
}
