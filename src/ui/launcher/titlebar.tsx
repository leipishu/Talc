import { getCurrentWindow } from "@tauri-apps/api/window";
import { Show } from "solid-js";
import { immersive, toggleImmersive } from "../../app/immersive";
import { setSettingsOpen } from "../../app/settings";
import { cycleTheme, theme } from "../../app/store";
import { t } from "../../i18n";
import { isDesktop } from "../../ipc/desktop";
import { TalcMark } from "../brand";
import { IconFocus, IconGear, IconMoon, IconSearch, IconSun } from "../icons";
import { IconButton } from "../kit/core/IconButton";
import { ModeMenu } from "../shell/ModeMenu";
import { WindowControls } from "../shell/WindowControls";

function startDrag(event: PointerEvent): void {
  if (!isDesktop || event.button !== 0) return;
  const target = event.target as Element | null;
  if (target?.closest("button, input, textarea, select, a")) return;
  void getCurrentWindow().startDragging();
}

/** 工作台自己的窗口栏。目标是单入口页，不叠第二条壳：品牌与全局控制在左，
 *  标题居中，搜索和设置收在右；真实窗口按钮保留，不做装饰性假红绿灯。 */
export function Titlebar(props: { title: string; onSearch?: () => void }) {
  return (
    <header class="titlebar" onPointerDown={startDrag}>
      <span class="brand" aria-label="Talc">
        <span class="brand__mark">
          <TalcMark size={18} />
        </span>
      </span>
      <ModeMenu />
      <span class="wtb-title">{props.title}</span>
      <div class="tb-right">
        <Show when={props.onSearch}>
          <IconButton label={t("launcher.search")} onClick={() => props.onSearch?.()}>
            <IconSearch size={15} />
          </IconButton>
        </Show>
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
