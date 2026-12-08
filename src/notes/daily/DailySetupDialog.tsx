import { Show, createResource, createSignal } from "solid-js";
import { Portal } from "solid-js/web";
import { t } from "../../i18n";
import { Select } from "../../ui/Select";
import { notesConfig, updateNotesConfig } from "../store/config";
import { workspace } from "../store/workspace";
import { listTemplates } from "../templates/templates";
import { openDaily } from "./daily";
import { closeDailySetup, dailySetupOffset } from "./setup";
import { Button } from "../../ui/kit/core/Button";

/** 为当前库开启日记。
 *
 *  第一次点"今日日记"时，库里连 `日记/` 都还没有——这时候直接建文件是
 *  擅自在别人的库里塞目录。先问一次：建在哪、用不用模板。之后就不再问，
 *  因为目录已经存在了。 */

function SetupFields(props: {
  dir: string;
  onDir: (value: string) => void;
  template: string;
  onTemplate: (value: string) => void;
  files: { path: string; title: string }[];
}) {
  return (
    <div class="nnew__form">
      <p class="nnew__hint">{t("notes.daily.setupBody")}</p>

      <label class="nnew__field">
        <span>{t("notes.settings.dailyDir")}</span>
        <input
          class="nnew__input nnew__input--wide"
          value={props.dir}
          autofocus
          onInput={(event) => props.onDir(event.currentTarget.value)}
        />
      </label>

      <div class="nnew__field">
        <span>{t("notes.settings.dailyTemplate")}</span>
        <Select
          class="nnew__input--wide"
          label={t("notes.settings.dailyTemplate")}
          value={props.template}
          options={[
            { id: "", label: t("notes.daily.setupNoTemplate") },
            ...props.files.map((file) => ({ id: file.path, label: file.title })),
          ]}
          onChange={props.onTemplate}
        />
      </div>

      <Show when={props.files.length === 0}>
        <p class="nnew__hint">{t("notes.daily.setupNoTemplates")}</p>
      </Show>
    </div>
  );
}

export function DailySetupDialog() {
  const config = notesConfig();
  const [dir, setDir] = createSignal(config.dailyDir);
  const [template, setTemplate] = createSignal(config.dailyTemplate);
  const [files] = createResource(() => workspace.vault ?? "", listTemplates);

  const enable = async (): Promise<void> => {
    const offset = dailySetupOffset() ?? 0;
    updateNotesConfig({ dailyDir: dir().trim(), dailyTemplate: template() });
    closeDailySetup();
    // 配置已经落盘，第二次调用不必再走一遍"要不要开启"的判断
    await openDaily(offset, true);
  };

  return (
    <Portal>
      <div class="ndiff" onClick={closeDailySetup}>
        <div
          class="ndiff__panel ndiff__panel--tiny"
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key === "Escape") closeDailySetup();
          }}
        >
          <header class="ndiff__head">{t("notes.daily.setupTitle")}</header>

          <SetupFields
            dir={dir()}
            onDir={setDir}
            template={template()}
            onTemplate={setTemplate}
            files={files() ?? []}
          />

          <footer class="ndiff__foot">
            <Button size="sm" onClick={closeDailySetup}>
              {t("settings.close")}
            </Button>
            <Button size="sm" tone="accent" onClick={() => void enable()}>
              {t("notes.daily.enable")}
            </Button>
          </footer>
        </div>
      </div>
    </Portal>
  );
}
