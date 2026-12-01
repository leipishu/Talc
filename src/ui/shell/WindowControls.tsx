import { getCurrentWindow } from "@tauri-apps/api/window";
import { t } from "../../i18n";
import { isDesktop } from "../../ipc";
import { showToast } from "../../app/store";
import { IconMinus, IconSquare, IconX } from "../icons";

export function WindowControls() {
  const win = () => (isDesktop ? getCurrentWindow() : null);
  const run = (action: () => Promise<void>) => {
    action().catch((error: unknown) =>
      showToast(t("toast.windowFailed", { reason: String(error) })),
    );
  };

  return (
    <div class="win">
      <button
        class="win-btn"
        aria-label={t("window.minimize")}
        onClick={() => {
          const target = win();
          if (target) run(() => target.minimize());
        }}
      >
        <IconMinus size={10} />
      </button>
      <button
        class="win-btn"
        aria-label={t("window.maximize")}
        onClick={() => {
          const target = win();
          if (target) run(() => target.toggleMaximize());
        }}
      >
        <IconSquare size={10} />
      </button>
      <button
        class="win-btn win-btn--close"
        aria-label={t("window.close")}
        onClick={() => {
          const target = win();
          if (target) run(() => target.close());
        }}
      >
        <IconX size={10} />
      </button>
    </div>
  );
}
