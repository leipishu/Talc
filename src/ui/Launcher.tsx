import { For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { currentMode, enterRoute, MODE_IDS } from "../app/modes";
import { MODES } from "../app/modes/registry";
import { t } from "../i18n";
import { lastOpened, recentFor } from "../app/recent";

function baseName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

/** 启动台：最近一次写作优先，其次三选一。 */
export function Launcher() {
  const last = () => lastOpened();

  return (
    <div class="launcher">
      <div class="launcher__inner">
        <header class="launcher__hero">
          <h1>{t("launcher.title")}</h1>
          <p>{t("launcher.subtitle")}</p>
        </header>

        <Show when={last()}>
          {(entry) => (
            <button class="resume" onClick={() => enterRoute(entry().id)}>
              <span class="resume__label">{t("launcher.resume")}</span>
              <span class="resume__name">{baseName(entry().path)}</span>
              <span class="resume__meta">
                {MODES[entry().id].label} · {entry().path}
              </span>
              <span class="resume__go">{t("launcher.open")}</span>
            </button>
          )}
        </Show>

        <div class="modes">
          <For each={MODE_IDS}>
            {(id) => {
              const recent = () => recentFor(id)[0];
              return (
                <button
                  class="mode-card"
                  classList={{ "is-on": currentMode() === id }}
                  onClick={() => enterRoute(id)}
                >
                  <span class="mode-card__icon">
                    <Dynamic component={MODES[id].icon} size={18} />
                  </span>
                  <span class="mode-card__title">{MODES[id].label}</span>
                  <span class="mode-card__desc">{MODES[id].blurb}</span>
                  <span class="mode-card__recent">
                    {recent() ? baseName(recent()) : t("launcher.never")}
                  </span>
                </button>
              );
            }}
          </For>
        </div>

        <footer class="launcher__foot">
          <span>{t("launcher.hintPalette")}</span>
          <span>{t("launcher.hintSettings")}</span>
          <span>{t("launcher.hintImmersive")}</span>
        </footer>
      </div>
    </div>
  );
}
