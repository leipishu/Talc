import { Show } from "solid-js";
import { vaultRoot } from "../app/store";
import { vault } from "../app/vault";

export function SidebarFoot() {
  const site = () => vault()?.site ?? null;
  return (
    <div class="sb-foot">
      <span class="sb-meta">{site()?.name ?? (vaultRoot() ? "未识别站点" : "未打开文件夹")}</span>
      <Show when={site()} fallback={<span class="sb-meta">手动模式</span>}>
        {(profile) => <span class="sb-meta sb-meta--accent">{profile().marker}</span>}
      </Show>
    </div>
  );
}
