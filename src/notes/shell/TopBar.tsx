import { getCurrentWindow } from "@tauri-apps/api/window";
import { For, Show } from "solid-js";
import { setSettingsOpen } from "../../app/settings";
import { cycleTheme, theme } from "../../app/store";
import { isDesktop } from "../../ipc";
import { t } from "../../i18n";
import { TalcMark, TalcWordmark } from "../../ui/brand";
import { IconChevronDown, IconGear, IconMoon, IconSun } from "../../ui/icons";
import { ModeMenu } from "../../ui/shell/ModeMenu";
import { WindowControls } from "../../ui/shell/WindowControls";
import { pickVault } from "../io";
import { activeTab, setTabMode } from "../store/tabs";
import { vaultName, workspace } from "../store/workspace";

/** 顶栏整条可拖，但按钮与输入框除外。与共享 TitleBar 同一套做法。 */
function startDrag(event: PointerEvent): void {
  if (!isDesktop || event.button !== 0) return;
  const target = event.target as Element | null;
  if (target?.closest("button, input, textarea, select, a")) return;
  void getCurrentWindow().startDragging();
}

/** 与博客完全一致的三种视图：源码 / 混合 / 直观。
 *  控件也是博客那套 `.seg`，文案共用 `mode.*`，两边不再各叫各的。 */
const VIEWS = [
  { id: "wysiwyg", label: "mode.wysiwyg" },
  { id: "hybrid", label: "mode.hybrid" },
  { id: "source", label: "mode.source" },
] as const;

function ViewSwitch() {
  const tab = () => activeTab();
  const current = () => tab()?.mode ?? "wysiwyg";

  return (
    <Show when={tab()}>
      <div class="seg" role="tablist" aria-label={t("view.label")}>
        <For each={VIEWS}>
          {(view) => (
            <button
              class="seg__item"
              classList={{ "is-on": current() === view.id }}
              role="tab"
              aria-selected={current() === view.id}
              onClick={() => {
                const target = tab();
                if (target) setTabMode(target.id, view.id);
              }}
            >
              {t(view.label)}
            </button>
          )}
        </For>
      </div>
    </Show>
  );
}

/** 笔记顶栏：与博客 TitleBar 同一组元素（品牌、模式、视图、主题、设置、窗口键），
 *  只把"仓库面包屑"换成"库切换"——笔记的根是一个库，不是一个仓库。 */
export function TopBar() {
  return (
    <header class="ntop" onPointerDown={startDrag}>
      <span class="brand" aria-label="Talc">
        <span class="brand__mark">
          <TalcMark size={18} />
        </span>
        <span class="brand__word">
          <TalcWordmark height={15} />
        </span>
      </span>

      <ModeMenu />

      <button
        class="ntop__vault"
        title={workspace.vault ?? t("notes.vault.open")}
        onClick={() => void pickVault()}
      >
        <span class="ntop__name">{vaultName() ?? t("notes.vault.none")}</span>
        <IconChevronDown size={10} />
      </button>

      <div class="ntop__drag" />

      <ViewSwitch />

      <button class="icon-btn" title={t("theme.toggle")} onClick={cycleTheme}>
        <Show when={theme() === "dark"} fallback={<IconSun />}>
          <IconMoon />
        </Show>
      </button>
      <button class="icon-btn" title={t("cmd.settings")} onClick={() => setSettingsOpen(true)}>
        <IconGear />
      </button>
      <WindowControls />
    </header>
  );
}
