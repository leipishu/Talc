import { Show } from "solid-js";
import { blogConfig, updateBlogConfig } from "../../../app/blogConfig";
import { sessions } from "../../../app/modes";
import { t } from "../../../i18n";
import { Empty, Row, Section, TextRow } from "../controls";
import { Toggle } from "../../kit/core/Toggle";

export function BlogSection() {
  const root = () => sessions.blog.root;

  return (
    <Show
      when={root()}
      fallback={<Empty title={t("settings.emptyBlog")} body={t("settings.emptyBlogHint")} />}
    >
      <Section title={t("settings.nav.blog")}>
        <Row label={t("settings.blogRepo")}>
          <span class="settings__path">{root()}</span>
        </Row>
        <TextRow
          label={t("settings.articleDir")}
          hint={t("settings.articleDirHint")}
          value={blogConfig().articleDir}
          placeholder={t("settings.articleDirPlaceholder")}
          onCommit={(articleDir) => updateBlogConfig({ articleDir })}
        />
        <Row label={t("settings.articleDraft")} hint={t("settings.articleDraftHint")}>
          <Toggle on={blogConfig().draft} onChange={(draft) => updateBlogConfig({ draft })} />
        </Row>
      </Section>
    </Show>
  );
}
