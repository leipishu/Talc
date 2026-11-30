import { For, Show } from "solid-js";
import { lastOpened, recentFor } from "../app/recent";
import { currentMode, enterRoute, MODE_IDS } from "../app/modes";
import { MODES } from "../app/modes/registry";

function baseName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

/** 启动台只做导航：进入模式后，每个模式自己的空状态负责"打开什么"。 */
export function Launcher() {
  const last = () => lastOpened();

  return (
    <div class="launcher">
      <div class="launcher__inner">
        <Show
          when={last()}
          fallback={
            <>
              <p class="launcher__label">还没有打开过任何仓库</p>
              <div class="launcher__spacer" />
            </>
          }
        >
          {(entry) => (
            <>
              <p class="launcher__label">继续上次</p>
              <button class="resume-card" onClick={() => enterRoute(entry().id)}>
                <span class="resume-card__name">{baseName(entry().path)}</span>
                <span class="resume-card__mode">{MODES[entry().id].label}</span>
              </button>
            </>
          )}
        </Show>

        <div class="cards">
          <For each={MODE_IDS}>
            {(id) => {
              const recent = () => recentFor(id)[0];
              return (
                <button
                  class="mode-card"
                  classList={{ "is-on": currentMode() === id }}
                  onClick={() => enterRoute(id)}
                >
                  <span class="mode-card__title">{MODES[id].label}</span>
                  <span class="mode-card__desc">{MODES[id].blurb}</span>
                  <span class="mode-card__recent">
                    {recent() ? `最近 ${baseName(recent())}` : "还没有打开过"}
                  </span>
                </button>
              );
            }}
          </For>
        </div>

        <div class="launcher__foot">
          <span>v0.0.0 · 预览版</span>
        </div>
      </div>
    </div>
  );
}
