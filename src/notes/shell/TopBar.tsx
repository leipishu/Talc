import { getCurrentWindow } from "@tauri-apps/api/window";
import { enterRoute } from "../../app/modes";
import { isDesktop } from "../../ipc";
import { t } from "../../i18n";
import { IconChevronDown, IconHome, IconNote } from "../../ui/icons";
import { WindowControls } from "../../ui/shell/WindowControls";
import { pickVault } from "../io";
import { vaultName, workspace } from "../store/workspace";

/** 顶栏整条可拖，但按钮与输入框除外。与共享 TitleBar 同一套做法。 */
function startDrag(event: PointerEvent): void {
  if (!isDesktop || event.button !== 0) return;
  const target = event.target as Element | null;
  if (target?.closest("button, input, textarea, select, a")) return;
  void getCurrentWindow().startDragging();
}

export function TopBar() {
  return (
    <header class="ntop" onPointerDown={startDrag}>
      <button
        class="ntop__vault"
        title={workspace.vault ?? t("notes.vault.open")}
        onClick={() => void pickVault()}
      >
        <IconNote size={15} />
        <span class="ntop__name">{vaultName() ?? t("notes.vault.none")}</span>
        <IconChevronDown size={11} />
      </button>

      <div class="ntop__drag" />

      <button
        class="nicon"
        title={t("notes.side.home")}
        aria-label={t("notes.side.home")}
        onClick={() => enterRoute("home")}
      >
        <IconHome size={15} />
      </button>
      <WindowControls />
    </header>
  );
}
