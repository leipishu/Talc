import { Show, createResource, onMount } from "solid-js";
import { t } from "../../i18n";
import { useMode } from "../../app/modes/context";
import { openDoc } from "../../app/modes/store";
import { refreshVault } from "../../app/vault";
import { showToast } from "../../app/store";
import { ensureDaily, isDesktop, readDocument } from "../../ipc";
import { IconCalendar } from "../icons";

function isoToday(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function DailyPanel() {
  const ctx = useMode();
  const today = () => isoToday();

  const [path, { refetch }] = createResource(
    () => ctx.session.root,
    async (root) => {
      if (!isDesktop || !root) return null;
      try {
        return await ensureDaily(root, today());
      } catch {
        return null;
      }
    },
  );

  onMount(() => void refetch());

  const open = async () => {
    const target = path();
    if (!target) {
      showToast(t("daily.noVault"));
      return;
    }
    try {
      openDoc(target, await readDocument(target));
    } catch (error) {
      showToast(`打开失败：${(error as { code?: string }).code ?? "unknown"}`);
    }
  };

  return (
    <div class="daily">
      <div class="daily__date">
        <IconCalendar size={14} />
        <b>{today()}</b>
      </div>
      <Show when={ctx.session.root} fallback={<p class="bl-empty">{t("daily.hint")}</p>}>
        <p class="daily__hint">{t("daily.auto")}</p>
        <button
          class="btn btn--primary"
          disabled={!path()}
          onClick={() => {
            void open();
            refreshVault();
          }}
        >
          {t("daily.open")}
        </button>
      </Show>
    </div>
  );
}
