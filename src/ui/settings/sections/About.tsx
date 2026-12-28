import { Show, type JSX } from "solid-js";
import { APP_VERSION_INFO, type ReleaseChannel } from "../../../app/version";
import { t } from "../../../i18n";
import { openExternal } from "../../../ipc";
import { TalcMark } from "../../brand";
import { TalcWordmark } from "../../wordmark";

const AUTHOR = "leipishu";
const REPO = "https://github.com/leipishu/Talc";

/**
 * Alpha / Beta 胶囊配色：Alpha 用琥珀色（--modified，深浅主题下均高对比），
 * Beta 用主题强调色（--accent）。几何与配色用令牌内联（同 CoverBadge），
 * 不新增全局 CSS 类名与声明，符合 check-styles 棘轮约束。
 */
function channelBadgeStyle(channel: Exclude<ReleaseChannel, null>): JSX.CSSProperties {
  const tone = channel === "alpha" ? "var(--modified)" : "var(--accent)";
  return {
    display: "inline-flex",
    "align-items": "center",
    gap: "5px",
    margin: "0",
    padding: "2px 10px",
    "border-radius": "var(--r-pill)",
    border: `1px solid color-mix(in srgb, ${tone} 38%, transparent)`,
    background: `linear-gradient(135deg, color-mix(in srgb, ${tone} 22%, transparent), color-mix(in srgb, ${tone} 12%, transparent))`,
    color: `color-mix(in srgb, ${tone} 82%, var(--text-1))`,
    "box-shadow": `0 0 14px -5px color-mix(in srgb, ${tone} 55%, transparent)`,
    "font-size": "var(--fs-meta)",
    "font-weight": "600",
    "letter-spacing": "0.04em",
    "font-variant-numeric": "tabular-nums",
    "line-height": "16px",
    "white-space": "nowrap",
  };
}

const badgeDotStyle: JSX.CSSProperties = {
  width: "5px",
  height: "5px",
  margin: "0",
  "border-radius": "50%",
  "background-color": "currentColor",
  opacity: "0.85",
};

/** 关于：应用图标、字标、版本（预发布带胶囊）、一句说明，再下面是三行元信息。整列居中。 */
export function AboutSection() {
  const openRepo = (): void => {
    void openExternal(REPO).catch(() => {
      // 浏览器预览里没有后端，链接只作展示
    });
  };

  return (
    <div class="about">
      <div class="about__icon" aria-hidden="true">
        <TalcMark size={58} />
      </div>
      <div class="about__word">
        <TalcWordmark height={52} />
      </div>
      <p
        class="about__version"
        title={APP_VERSION_INFO.version}
        style={{
          display: "flex",
          "align-items": "center",
          "justify-content": "center",
          gap: "10px",
        }}
      >
        <span style={{ margin: "0" }}>
          <span style={{ "margin-right": "6px", color: "var(--text-3)" }}>
            {t("settings.aboutVersion")}
          </span>
          <span style={{ margin: "0", color: "var(--text-2)" }}>{APP_VERSION_INFO.base}</span>
        </span>
        <Show when={APP_VERSION_INFO.channel}>
          {(channel) => (
            <span class="about__channel-badge" style={channelBadgeStyle(channel())}>
              <span aria-hidden="true" style={badgeDotStyle} />
              {APP_VERSION_INFO.channelLabel}
            </span>
          )}
        </Show>
      </p>
      <p class="about__desc">{t("settings.aboutBody")}</p>
      <dl class="about__meta">
        <div>
          <dt>{t("settings.aboutAuthor")}</dt>
          <dd>{AUTHOR}</dd>
        </div>
        <div>
          <dt>{t("settings.aboutProject")}</dt>
          <dd>
            <button class="about__link" onClick={openRepo}>
              {REPO.replace("https://", "")}
            </button>
          </dd>
        </div>
        <div>
          <dt>{t("settings.aboutLicense")}</dt>
          <dd>MIT OR Apache-2.0</dd>
        </div>
      </dl>
    </div>
  );
}
