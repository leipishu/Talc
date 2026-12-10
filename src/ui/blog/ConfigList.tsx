import { For, Show, createResource, createSignal } from "solid-js";
import { t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import { fsRev } from "../../app/store";
import { openExternal, siteConfig, type ConfigEntry, type Risk } from "../../ipc";
import { Button } from "../kit/core/Button";

/** 字典里的键是数据，不是字面量：这里必须放宽到 string。 */
const tr = (key: string) => t(key as MessageKey);

/** 只有危险档才需要一句「改错会怎样」。 */
const RISK: Partial<Record<Risk, MessageKey>> = {
  affects_urls: "site.risk.urls",
  affects_deploy: "site.risk.deploy",
  breaks_build: "site.risk.build",
};

/** 展开后的引导：一句说明、一个示例、改错的后果、去哪查文档。 */
function ConfigDetail(props: { entry: ConfigEntry }) {
  const field = () => props.entry.field;
  return (
    <div class="art-hint">
      <div>{tr(field().summary)}</div>
      <Show when={field().example}>
        {(example) => (
          <div>
            {t("site.configExample")}：{example()}
          </div>
        )}
      </Show>
      <Show when={RISK[field().risk]}>
        {(risk) => (
          <div>
            {t("site.configRisk")}：{t(risk())}
          </div>
        )}
      </Show>
      <Show when={props.entry.file}>
        {(file) => (
          <div>
            {t("site.configSource")}：{file()}
          </div>
        )}
      </Show>
      <Show when={field().doc}>
        {(doc) => (
          <Button size="sm" appearance="bare" onClick={() => void openExternal(doc())}>
            {t("site.configDoc")}
          </Button>
        )}
      </Show>
    </div>
  );
}

/** 一行配置：点开才显示说明、示例、风险与文档——默认不铺开一堵字墙。 */
function ConfigRow(props: { entry: ConfigEntry }) {
  const [open, setOpen] = createSignal(false);
  const field = () => props.entry.field;
  const toggle = () => setOpen(!open());

  return (
    <div>
      <div
        class="site__row"
        role="button"
        tabIndex={0}
        aria-expanded={open()}
        style={{ cursor: "pointer" }}
        onClick={toggle}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            toggle();
          }
        }}
      >
        <span title={field().key}>{tr(field().label)}</span>
        <b title={props.entry.file ?? ""}>{props.entry.value ?? t("site.configNotSet")}</b>
      </div>
      <Show when={open()}>
        <ConfigDetail entry={props.entry} />
      </Show>
    </div>
  );
}

/** 配置页签：字典顺序、真实取值、按需展开的引导。
 *
 *  只读：这里不写盘。TS/JS 配置整体标「只读」，YAML/TOML 也等到写回那一期。 */
export function ConfigList(props: { root: string }) {
  const [entries] = createResource(
    () => [props.root, fsRev()] as const,
    ([path]) => siteConfig(path),
  );

  const readOnly = () => (entries() ?? []).every((entry) => !entry.writable);

  return (
    <Show when={entries()?.length} fallback={<p class="art-hint">{t("site.configEmpty")}</p>}>
      <Show when={readOnly()}>
        <p class="art-hint">{t("site.configReadOnly")}</p>
      </Show>
      <div class="site">
        <For each={entries()}>{(entry) => <ConfigRow entry={entry} />}</For>
      </div>
    </Show>
  );
}
