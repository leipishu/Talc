import { getCurrentWindow } from "@tauri-apps/api/window";
import { isDesktop } from "../../ipc";
import { showToast } from "../../app/store";
import { IconMinus, IconSquare, IconX } from "../icons";

export function WindowControls() {
  const win = () => (isDesktop ? getCurrentWindow() : null);
  const run = (action: () => Promise<void>) => {
    action().catch((error: unknown) => showToast(`窗口操作失败：${String(error)}`));
  };

  return (
    <div class="win">
      <button
        class="win-btn"
        aria-label="最小化"
        onClick={() => {
          const target = win();
          if (target) run(() => target.minimize());
        }}
      >
        <IconMinus size={10} />
      </button>
      <button
        class="win-btn"
        aria-label="最大化"
        onClick={() => {
          const target = win();
          if (target) run(() => target.toggleMaximize());
        }}
      >
        <IconSquare size={10} />
      </button>
      <button
        class="win-btn win-btn--close"
        aria-label="关闭"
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
