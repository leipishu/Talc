import { Show } from "solid-js";
import { openFolder } from "../../app/document";
import { useMode } from "../../app/modes/context";
import { vault } from "../../app/vault";

function Row(props: { label: string; value: string; title?: string }) {
  return (
    <div class="site__row">
      <span>{props.label}</span>
      <b title={props.title ?? props.value}>{props.value}</b>
    </div>
  );
}

/** 站点面板只回答一件事：这个仓库被识别成了什么。 */
export function SitePanel() {
  const ctx = useMode();
  const site = () => vault()?.site ?? null;

  return (
    <Show
      when={ctx.session.root}
      fallback={
        <div class="panel-empty">
          <p>还没有打开仓库。</p>
          <button class="btn" onClick={() => void openFolder()}>
            打开文件夹
          </button>
        </div>
      }
    >
      <div class="site">
        <Row label="仓库" value={ctx.session.root ?? ""} />
        <Show when={site()} fallback={<p class="bl-empty">未识别为博客站点，按普通文件夹处理。</p>}>
          {(profile) => (
            <>
              <Row label="框架" value={profile().name} />
              <Row label="内容根" value={profile().content_roots.join(" / ") || "—"} />
              <Row label="字段" value={profile().front_matter} />
              <Row label="标记" value={profile().marker} />
            </>
          )}
        </Show>
      </div>
    </Show>
  );
}
