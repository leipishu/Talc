import { getCurrentWindow } from "@tauri-apps/api/window";
import { Show, createMemo } from "solid-js";
import { currentMode, leafIds, paneView, setViewAll } from "../../app/modes";
import { MODES } from "../../app/modes/registry";
import { commonView } from "../../app/modes/types";
import type { ModeId, ViewMode } from "../../app/modes/types";
import { openExportForActive } from "../../app/export/state";
import { focusedTarget } from "../../app/export/target";
import { newFor } from "../../app/newMode";
import { immersive, toggleImmersive } from "../../app/immersive";
import { setSettingsOpen } from "../../app/settings";
import { cycleTheme, theme } from "../../app/store";
import { t } from "../../i18n";
import { isDesktop } from "../../ipc/desktop";
import { TalcMark } from "../brand";
import { TalcWordmark } from "../wordmark";
import { IconFocus, IconGear, IconMoon, IconSun } from "../icons";
import { IconExport } from "../export/icon";
import { Segmented } from "../kit/core/Segmented";
import { ModeMenu } from "./ModeMenu";
import { NewButton } from "./NewButton";
import { RootSwitch } from "./RootSwitch";
import { WindowControls } from "./WindowControls";
import { IconButton } from "../kit/core/IconButton";

/** 顶栏的视图切换改的是**全部窗格**：分屏之后"当前这一栏"不再等于用户想要的范围，
 *  顶栏是整块编辑区的开关，栏内那组（`TabStrip` 里的）才是单栏的开关。
 *
 *  各栏已经各是一档时不点亮任何一项，悬停文案说明原因——随手点亮一栏就是在撒谎。
 *  单栏时这里与栏内那组等价，所以栏内那组只在分屏时出现。 */
function ViewSwitch(props: { id: ModeId }) {
  const views = createMemo<ViewMode[]>(() =>
    leafIds(props.id).map((leaf) => paneView(props.id, leaf)),
  );
  const shared = createMemo<ViewMode | null>(() => commonView(views()));
  const mixed = () => views().length > 1 && shared() === null;

  return (
    <Segmented
      role="tablist"
      label={mixed() ? t("view.mixed") : t("view.all")}
      title={mixed() ? t("view.mixed") : t("view.all")}
      value={shared()}
      options={MODES[props.id].views.map((view) => ({ id: view, label: t(`mode.${view}`) }))}
      onPick={(view) => setViewAll(props.id, view)}
    />
  );
}

/** 顶栏整条都能拖。Tauri 自带的 data-tauri-drag-region 只在"正好点到带属性的那个元素"
 *  时生效——点到品牌字样、留白、右侧空白都不会动，所以这里自己接管：
 *  除了按钮和输入框，按哪儿都能拖。 */
function startDrag(event: PointerEvent): void {
  if (!isDesktop || event.button !== 0) return;
  const target = event.target as Element | null;
  if (target?.closest("button, input, textarea, select, a")) return;
  void getCurrentWindow().startDragging();
}

/** 顶栏只放全局的东西：品牌、模式、文件夹、视图切换、主题与设置。
 *  文件名与多开标签交给下面的标签条，不再挤这一行。 */
export function TitleBar() {
  const id = () => currentMode();

  return (
    <header class="titlebar" onPointerDown={startDrag}>
      <span class="brand" aria-label="Talc">
        <span class="brand__mark">
          <TalcMark size={18} />
        </span>
        <span class="brand__word">
          <TalcWordmark height={15} />
        </span>
      </span>

      <ModeMenu />
      <RootSwitch />
      <Show when={id()}>
        {(mode) => (
          <>
            <NewButton onClick={() => newFor(mode())} />
            {/* 导出紧跟新建：两者都是"对当前这篇动手"，放在同一组。
                没有打开文件时置灰——导出只针对编辑器里的那一篇，不猜目标。 */}
            <IconButton
              label={t("export.action")}
              title={t("export.actionHint")}
              disabled={!isDesktop || focusedTarget() === null}
              onClick={openExportForActive}
            >
              <IconExport size={14} />
            </IconButton>
          </>
        )}
      </Show>

      <div class="tb-right">
        <Show when={id()}>{(mode) => <ViewSwitch id={mode()} />}</Show>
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
      </div>
    </header>
  );
}
