import { Show, createResource, onMount } from "solid-js";
import { useMode } from "../../app/modes/context";
import { openDoc } from "../../app/modes/store";
import { showToast } from "../../app/store";
import { isDesktop, readDocument, writeDocument } from "../../ipc";
import { IconCalendar } from "../icons";

function isoToday(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function join(root: string, name: string): string {
  const separator = root.endsWith("/") || root.endsWith("\\") ? "" : "/";
  return `${root}${separator}${name}`;
}

export function DailyPanel() {
  const ctx = useMode();
  const today = () => isoToday();
  const path = () => {
    const root = ctx.session.root;
    return root ? join(root, `${today()}.md`) : null;
  };

  const [exists, { refetch }] = createResource(
    () => path(),
    async (target) => {
      if (!isDesktop || !target) return false;
      try {
        await readDocument(target);
        return true;
      } catch {
        return false;
      }
    },
  );

  onMount(() => void refetch());

  const open = async () => {
    const target = path();
    if (!target) {
      showToast("先打开一个 vault");
      return;
    }
    try {
      openDoc(target, await readDocument(target));
    } catch {
      const seed = `# ${today()}\n\n`;
      try {
        await writeDocument(target, seed);
        openDoc(target, seed);
        await refetch();
      } catch (error) {
        showToast(`创建失败：${(error as { code?: string }).code ?? "unknown"}`);
      }
    }
  };

  return (
    <div class="daily">
      <div class="daily__date">
        <IconCalendar size={14} />
        <b>{today()}</b>
      </div>
      <Show when={ctx.session.root} fallback={<p class="bl-empty">打开 vault 后可以写日记。</p>}>
        <p class="daily__hint">{exists() ? "今日日记已存在。" : "今日日记还没创建。"}</p>
        <button class="btn btn--primary" onClick={() => void open()}>
          {exists() ? "打开今日日记" : "创建今日日记"}
        </button>
      </Show>
    </div>
  );
}
