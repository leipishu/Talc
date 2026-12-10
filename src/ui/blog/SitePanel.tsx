import { For, Show, createSignal } from "solid-js";
import { openFolder } from "../../app/document";
import { useMode } from "../../app/modes/context";
import { t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import type { RootKind, SiteProfile } from "../../ipc";
import { vault } from "../../app/vault";
import { Button } from "../kit/core/Button";
import { ConfigList } from "./ConfigList";

function Row(props: { label: string; value: string; title?: string }) {
  return (
    <div class="site__row">
      <span>{props.label}</span>
      <b title={props.title ?? props.value}>{props.value}</b>
    </div>
  );
}

/** 内容根的标签：同一个 `content` 目录，在 Hugo 里是文章，在 VitePress 里是文档。 */
const KIND: Record<RootKind, MessageKey> = {
  blog: "site.kind.blog",
  docs: "site.kind.docs",
  pages: "site.kind.pages",
  mixed: "site.kind.mixed",
};

/** 画像的只读摘要：识别结果 + 配置散落在哪里。 */
function ProfileRows(props: { profile: SiteProfile }) {
  return (
    <>
      <Row
        label={t("site.framework")}
        value={props.profile.id === "custom" ? t("site.custom") : props.profile.name}
      />
      <div class="site__row">
        <span>{t("site.roots")}</span>
        <b>
          <For each={props.profile.roots} fallback={"—"}>
            {(root) => (
              <span title={root.path}>
                {root.path}
                {`（${t(KIND[root.kind])}）`}
              </span>
            )}
          </For>
        </b>
      </div>
      <Row
        label={t("site.sections")}
        value={props.profile.sections.descriptor_names.join(" / ") || t("site.sectionsNone")}
      />
      <Row
        label={t("site.configs")}
        value={String(props.profile.configs.length)}
        title={props.profile.configs.map((item) => item.path).join("\n")}
      />
      <Row
        label={t("site.template")}
        value={props.profile.template ?? "—"}
        title={props.profile.template ?? ""}
      />
      <Row label={t("site.fields")} value={props.profile.front_matter} />
      <Row label={t("site.marker")} value={props.profile.marker} />
    </>
  );
}

/** 站点面板：概览回答「这是什么仓库」，配置回答「哪些键能改、改错会怎样」。 */
export function SitePanel() {
  const ctx = useMode();
  const site = () => vault()?.site ?? null;
  const [tab, setTab] = createSignal<"overview" | "config">("overview");

  return (
    <Show
      when={ctx.session.root}
      fallback={
        <div class="panel-empty">
          <p>{t("article.noRepo")}</p>
          <Button size="sm" onClick={() => void openFolder()}>
            {t("article.openFolder")}
          </Button>
        </div>
      }
    >
      <Show when={site()} fallback={<p class="bl-empty">{t("site.unknown")}</p>}>
        {(profile) => (
          <>
            <div class="art-new">
              <Button
                size="sm"
                appearance="ghost"
                on={tab() === "overview"}
                onClick={() => setTab("overview")}
              >
                {t("site.tabOverview")}
              </Button>
              <Button
                size="sm"
                appearance="ghost"
                on={tab() === "config"}
                onClick={() => setTab("config")}
              >
                {t("site.tabConfig")}
              </Button>
            </div>
            <Show
              when={tab() === "overview"}
              fallback={<ConfigList root={ctx.session.root ?? ""} />}
            >
              <div class="site">
                <Row label={t("site.repo")} value={ctx.session.root ?? ""} />
                <ProfileRows profile={profile()} />
              </div>
            </Show>
          </>
        )}
      </Show>
    </Show>
  );
}
