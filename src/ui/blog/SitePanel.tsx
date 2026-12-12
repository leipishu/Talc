import { For, Show, createResource } from "solid-js";
import { openFolder } from "../../app/document";
import { useMode } from "../../app/modes/context";
import { openVirtual } from "../../app/modes/store";
import { t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import { fsRev } from "../../app/store";
import { siteCheck, type RootKind, type SiteProfile } from "../../ipc";
import { vault } from "../../app/vault";
import { Button } from "../kit/core/Button";
import { IssueRow } from "./CheckList";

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

/** 配置文件的实际格式。自定义站点常见 JSON：面板上要能和「文章属性」分开看，
 *  否则「文章属性 yaml」很容易被读成「站点配置是 yaml」。 */
function configFormats(profile: SiteProfile): string {
  const names = [...new Set(profile.configs.map((item) => item.format.toUpperCase()))];
  return names.join(" / ") || "—";
}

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
      <Row label={t("site.configFormats")} value={configFormats(props.profile)} />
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

/** 检查摘要：只露前三条，明细在控制台里。 */
function CheckSummary(props: { root: string }) {
  const [issues] = createResource(
    () => [props.root, fsRev()] as const,
    ([path]) => siteCheck(path),
  );
  const total = () => issues()?.length ?? 0;

  return (
    <Show when={total() > 0} fallback={<p class="empty-state">{t("site.checkEmpty")}</p>}>
      <div class="site">
        <For each={issues()?.slice(0, 3)}>{(issue) => <IssueRow issue={issue} />}</For>
        <Show when={total() > 3}>
          <p class="art-hint">{t("site.checkCount", { count: String(total()) })}</p>
        </Show>
      </div>
    </Show>
  );
}

/** 站点面板只做导航：概览、检查摘要、打开控制台。
 *
 *  配置与数据的编辑在控制台标签页里——侧栏宽度放不下二十个键，
 *  而且它应该能和文章并排。 */
export function SitePanel() {
  const ctx = useMode();
  const site = () => vault()?.site ?? null;
  const root = () => ctx.session.root ?? "";

  return (
    <Show
      when={ctx.session.root}
      fallback={
        <div class="empty-state empty-state--panel">
          <p>{t("article.noRepo")}</p>
          <Button size="sm" onClick={() => void openFolder()}>
            {t("article.openFolder")}
          </Button>
        </div>
      }
    >
      <Show when={site()} fallback={<p class="empty-state">{t("site.unknown")}</p>}>
        {(profile) => (
          <>
            <div class="site">
              <Row label={t("site.repo")} value={root()} />
              <ProfileRows profile={profile()} />
            </div>
            <div class="art-new">
              <Button size="sm" onClick={() => openVirtual("console", root())}>
                {t("console.open")}
              </Button>
            </div>
            <CheckSummary root={root()} />
          </>
        )}
      </Show>
    </Show>
  );
}
