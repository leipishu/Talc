import { getCurrentWindow } from "@tauri-apps/api/window";
import { Show, createMemo } from "solid-js";
import { setSettingsOpen } from "../../app/settings";
import { immersive, toggleImmersive } from "../../app/immersive";
import { cycleTheme, theme } from "../../app/store";
import { commonView } from "../../app/modes/types";
import type { ViewMode } from "../../app/modes/types";
import { isDesktop } from "../../ipc";
import { t } from "../../i18n";
import { TalcMark } from "../../ui/brand";
import { Async } from "../../app/async";
import { chunk } from "../../app/chunks";
import { IconFocus, IconGear, IconMoon, IconSun } from "../../ui/icons";
import { IconExport } from "../../ui/export/icon";
import { Segmented } from "../../ui/kit/core/Segmented";
import { ModeMenu } from "../../ui/shell/ModeMenu";
import { RootMenu } from "../../ui/shell/RootMenu";
import { NewButton } from "../../ui/shell/NewButton";
import { WindowControls } from "../../ui/shell/WindowControls";
import { pickVault } from "../io";
import { notesActiveTarget, openNotesExport } from "../export";
import { requestVaultCreate } from "../onboarding/store";
import { NOTES_VIEWS, setModeAll } from "../store/tabs";
import { vaultName, workspace } from "../store/workspace";
import { IconButton } from "../../ui/kit/core/IconButton";
import { collectLeaves } from "../../layout/layoutTree";

/** 顶栏整条可拖，但按钮与输入框除外。与共享 TitleBar 同一套做法。 */
function startDrag(event: PointerEvent): void {
  if (!isDesktop || event.button !== 0) return;
  const target = event.target as Element | null;
  if (target?.closest("button, input, textarea, select, a")) return;
  void getCurrentWindow().startDragging();
}

/** 与博客完全一致的三种视图：源码 / 混合 / 直观。
 *  控件也是博客那套 <Segmented>，文案共用 `mode.*`，两边不再各叫各的。 */
function ViewSwitch() {
  // 每栏各算一档：空窗格没有"正在看的这一篇"，不参与比较
  const modes = createMemo<ViewMode[]>(() =>
    collectLeaves(workspace.layout)
      .map((leaf) => (leaf.active ? workspace.tabs[leaf.active]?.mode : null))
      .filter((mode): mode is ViewMode => Boolean(mode)),
  );
  const shared = () => commonView(modes());
  const mixed = () => modes().length > 1 && shared() === null;

  return (
    <Show when={modes().length > 0}>
      <Segmented
        role="tablist"
        label={mixed() ? t("view.mixed") : t("view.all")}
        title={mixed() ? t("view.mixed") : t("view.all")}
        value={shared()}
        options={NOTES_VIEWS.map((view) => ({ id: view.id, label: t(view.label) }))}
        onPick={(mode) => setModeAll(mode)}
      />
    </Show>
  );
}

/** 笔记顶栏：与博客 TitleBar 同一组元素（品牌、模式、视图、主题、设置、窗口键），
 *  只把"仓库面包屑"换成"库切换"——笔记的根是一个库，不是一个仓库。 */
// 花体字标的 path 数据约 14KB，单独成块按需加载：不进笔记首屏静态闭包
const TalcWordmark = Async("chunk:wordmark", chunk.wordmark);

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

      <RootMenu
        mode={() => "notes"}
        name={() => vaultName() ?? t("notes.vault.none")}
        title={() => workspace.vault ?? t("notes.vault.open")}
        current={() => workspace.vault}
        triggerClass="ntop__vault"
        nameClass="ntop__name"
        openLabel={() => t("notes.vault.open")}
        onOpen={() => void pickVault()}
      />

      <NewButton onClick={requestVaultCreate} />
      {/* 与共享顶栏同一位置：新建右侧，没有打开笔记时置灰 */}
      <IconButton
        label={t("export.action")}
        title={t("export.actionHint")}
        disabled={!isDesktop || notesActiveTarget() === null}
        onClick={() => openNotesExport()}
      >
        <IconExport size={14} />
      </IconButton>

      <div class="ntop__drag" />

      <ViewSwitch />

      <IconButton
        label={immersive() ? t("immersive.exit") : t("immersive.enter")}
        title={immersive() ? t("immersive.exitHint") : t("immersive.enterHint")}
        on={immersive()}
        onClick={toggleImmersive}
      >
        <IconFocus size={15} />
      </IconButton>
      <IconButton label={t("theme.toggle")} onClick={cycleTheme}>
        <Show when={theme() === "dark"} fallback={<IconSun />}>
          <IconMoon />
        </Show>
      </IconButton>
      <IconButton label={t("cmd.settings")} onClick={() => setSettingsOpen(true)}>
        <IconGear />
      </IconButton>
      <WindowControls />
    </header>
  );
}
