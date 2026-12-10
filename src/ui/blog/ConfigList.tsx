import { For, Show, createResource, createSignal } from "solid-js";
import { t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import { fsRev, showToast } from "../../app/store";
import { openExternal, siteConfig, sitePatchConfig, type ConfigEntry, type Risk } from "../../ipc";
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
function ConfigDetail(props: { entry: ConfigEntry; onEdit?: () => void }) {
  const field = () => props.entry.field;
  return (
    <div class="art-hint">
      <Show when={props.entry.known} fallback={<div>{t("site.configUnknown")}</div>}>
        <div>{tr(field().summary)}</div>
      </Show>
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
      <Show when={props.onEdit}>
        <Button size="sm" appearance="bare" onClick={() => props.onEdit?.()}>
          {t("site.edit")}
        </Button>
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

/** 存盘前先按控件类型挡一道：数字框里写汉字，不该等到构建失败才发现。 */
function invalidValue(kind: string, value: string): string {
  if (kind === "number" && (value.trim() === "" || Number.isNaN(Number(value)))) {
    return t("site.invalidNumber");
  }
  if (kind === "flag" && value !== "true" && value !== "false") {
    return t("site.invalidFlag");
  }
  return "";
}

/** 就地改一个标量：回车保存，Esc 取消。写盘在后端，带备份与行级补丁。 */
function ConfigEditor(props: { entry: ConfigEntry; root: string; onDone: () => void }) {
  const [draft, setDraft] = createSignal(props.entry.value ?? "");
  const [error, setError] = createSignal("");

  const commit = async () => {
    const message = invalidValue(props.entry.field.kind, draft());
    if (message) {
      setError(message);
      return;
    }
    const file = props.entry.file;
    if (!file) return;
    if (props.entry.field.risk !== "safe" && !window.confirm(t("site.confirmRisk"))) return;

    try {
      const result = await sitePatchConfig(props.root, file, props.entry.field.key, draft());
      showToast(result.applied ? t("site.patchDone") : t("site.patchRefused"));
    } catch {
      showToast(t("site.patchRefused"));
    }
    props.onDone();
  };

  return (
    <>
      <div class="art-new">
        <input
          class="art-new__input"
          value={draft()}
          ref={(el) => el.focus()}
          onInput={(event) => {
            setError("");
            setDraft(event.currentTarget.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void commit();
            }
            if (event.key === "Escape") {
              event.preventDefault();
              props.onDone();
            }
          }}
        />
      </div>
      <Show when={error()}>{(message) => <p class="art-hint">{message()}</p>}</Show>
    </>
  );
}

/** 一行配置：点开才显示说明、示例、风险与文档——默认不铺开一堵字墙。 */
function ConfigRow(props: { entry: ConfigEntry; root: string; onSaved: () => void }) {
  const [open, setOpen] = createSignal(false);
  const [editing, setEditing] = createSignal(false);
  const field = () => props.entry.field;
  const toggle = () => setOpen(!open());

  return (
    <div>
      <Show
        when={editing()}
        fallback={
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
            <span title={field().key}>{props.entry.known ? tr(field().label) : field().key}</span>
            <b title={props.entry.file ?? ""}>{props.entry.value ?? t("site.configNotSet")}</b>
          </div>
        }
      >
        <ConfigEditor
          entry={props.entry}
          root={props.root}
          onDone={() => {
            setEditing(false);
            props.onSaved();
          }}
        />
      </Show>
      <Show when={open() && !editing()}>
        <ConfigDetail
          entry={props.entry}
          onEdit={props.entry.writable ? () => setEditing(true) : undefined}
        />
      </Show>
    </div>
  );
}

/** 配置页签：字典顺序、真实取值、按需展开的引导。
 *
 *  能写的只有 YAML / TOML；TS/JS 配置整体标「只读」，这里不给修改入口。 */
export function ConfigList(props: { root: string }) {
  const [entries, { refetch }] = createResource(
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
        <For each={entries()}>
          {(entry) => <ConfigRow entry={entry} root={props.root} onSaved={() => void refetch()} />}
        </For>
      </div>
    </Show>
  );
}
