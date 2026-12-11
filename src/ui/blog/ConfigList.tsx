import { For, Show, createMemo, createResource, createSignal } from "solid-js";
import { t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import { fsRev, showToast } from "../../app/store";
import { openExternal, siteConfig, sitePatchConfig, type ConfigEntry, type Risk } from "../../ipc";
import { Button } from "../kit/core/Button";
import { Input } from "../kit/core/Input";
import { Toggle } from "../kit/core/Toggle";
import {
  CARD,
  CARD_CONTROL,
  CARD_FOOT,
  CARD_GRID,
  CARD_HEAD,
  CARD_KEYS,
  CARD_NOTE,
  CARD_RISK,
  CARD_TITLE,
  CARD_VALUE,
} from "./cardStyles";
import { filterEntries } from "./configSearch";
import { refusalText } from "./refusal";

/** 字典里的键是数据，不是字面量。 */
const tr = (key: string) => t(key as MessageKey);

const RISK: Partial<Record<Risk, MessageKey>> = {
  affects_urls: "site.risk.urls",
  affects_deploy: "site.risk.deploy",
  breaks_build: "site.risk.build",
};

function labelOf(entry: ConfigEntry): string {
  return entry.known ? tr(entry.field.label) : entry.field.key;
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

/** 值控件：能写就是输入框，不能写就是一段文字。改一个值只要「点、敲、回车」。 */
function ConfigControl(props: { entry: ConfigEntry; root: string; onSaved: () => void }) {
  const [draft, setDraft] = createSignal(props.entry.value ?? "");
  const [error, setError] = createSignal("");
  // 已写入的值：失焦时不再重复写一次（refetch 会让输入框重新挂载）
  let saved = props.entry.value ?? "";
  const field = () => props.entry.field;

  const commit = async (value: string) => {
    const file = props.entry.file;
    if (!file || value === saved) return;
    const message = invalidValue(field().kind, value);
    if (message) {
      setError(message);
      return;
    }
    if (field().risk !== "safe" && !window.confirm(t("site.confirmRisk"))) return;
    try {
      const result = await sitePatchConfig(props.root, file, field().key, value);
      if (!result.applied) {
        showToast(t(refusalText(result.reason)));
        return;
      }
      saved = value;
      setError("");
      props.onSaved();
    } catch {
      showToast(t("site.patchRefused"));
    }
  };

  if (field().kind === "flag") {
    return (
      <div style={CARD_CONTROL}>
        <Toggle
          on={props.entry.value === "true"}
          label={labelOf(props.entry)}
          onChange={(next) => void commit(next ? "true" : "false")}
        />
      </div>
    );
  }

  return (
    <>
      <Input
        size="sm"
        value={draft()}
        placeholder={field().example ?? ""}
        onInput={(value) => {
          setError("");
          setDraft(value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void commit(draft());
          }
        }}
        onBlur={() => void commit(draft())}
      />
      <Show when={error()}>{(message) => <div style={CARD_NOTE}>{message()}</div>}</Show>
    </>
  );
}

/** 一块结构（`params`、`themeConfig.sidebar`）：不再把 `{ a, b }` 当值显示，
 *  而是说清楚"有几项、分别叫什么"，改它去代码编辑器。 */
function BlockValue(props: { entry: ConfigEntry }) {
  const keys = () => props.entry.children;
  return (
    <>
      <div style={CARD_CONTROL}>
        <span style={CARD_VALUE}>
          {keys().length > 0
            ? t("site.configBlock", { count: String(keys().length) })
            : t("site.configGroup")}
        </span>
      </div>
      <Show when={keys().length > 0}>
        <div style={CARD_KEYS} title={keys().join("、")}>
          {keys().join("、")}
        </div>
      </Show>
    </>
  );
}

/** 卡片的第三行：块 / 表单 / 纯文本三选一。 */
function ConfigValue(props: { entry: ConfigEntry; root: string; onSaved: () => void }) {
  return (
    <Show when={props.entry.shape !== "map"} fallback={<BlockValue entry={props.entry} />}>
      <Show
        when={props.entry.writable}
        fallback={
          <div style={CARD_CONTROL}>
            <span style={CARD_VALUE}>{props.entry.value ?? t("site.configNotSet")}</span>
          </div>
        }
      >
        <ConfigControl entry={props.entry} root={props.root} onSaved={props.onSaved} />
      </Show>
    </Show>
  );
}

/** 一张配置卡片：标签、一句说明、值控件、来源，以及"去代码里改"的入口。 */
function ConfigCard(props: {
  entry: ConfigEntry;
  root: string;
  onSaved: () => void;
  onEditFile: (file: string) => void;
}) {
  const field = () => props.entry.field;

  return (
    <div style={CARD}>
      <div style={CARD_HEAD}>
        <span style={CARD_TITLE} title={field().key}>
          {labelOf(props.entry)}
        </span>
        <Show when={RISK[field().risk]}>
          {(risk) => (
            <span style={CARD_RISK} title={t(risk())}>
              {t("site.configRisk")}
            </span>
          )}
        </Show>
      </div>
      <Show
        when={props.entry.known}
        fallback={<div style={CARD_NOTE}>{t("site.configUnknown")}</div>}
      >
        <div style={CARD_NOTE}>{tr(field().summary)}</div>
      </Show>
      <ConfigValue entry={props.entry} root={props.root} onSaved={props.onSaved} />
      <div style={CARD_FOOT}>
        <span title={props.entry.file ?? ""}>{props.entry.file ?? ""}</span>
        <span style={{ display: "flex", gap: "6px" }}>
          <Show when={field().doc}>
            {(doc) => (
              <Button size="sm" appearance="bare" onClick={() => void openExternal(doc())}>
                {t("site.configDoc")}
              </Button>
            )}
          </Show>
          <Show when={props.entry.file}>
            {(file) => (
              <Button size="sm" appearance="bare" onClick={() => props.onEditFile(file())}>
                {t("site.editCode")}
              </Button>
            )}
          </Show>
        </span>
      </div>
    </div>
  );
}

/** 配置页签：一屏看完所有键，带搜索。
 *
 *  卡片直接内联控件，是为了把「改一个值」压到一次点击：
 *  以前是 展开 → 点修改 → 输入 → 回车，现在是 点输入框 → 输入 → 回车。
 *
 *  结构化的键（`params`、`themeConfig.sidebar`）与 TS/JS 配置不走表单：
 *  前者是块，后者是代码。两张都交给文件页的代码编辑器。 */
export function ConfigList(props: { root: string; onEditFile: (file: string) => void }) {
  const [entries, { refetch }] = createResource(
    () => [props.root, fsRev()] as const,
    ([path]) => siteConfig(path),
  );
  const [query, setQuery] = createSignal("");

  const visible = createMemo(() => filterEntries(entries() ?? [], query(), labelOf));
  const total = () => entries()?.length ?? 0;

  return (
    <>
      <div class="art-new">
        <Input
          size="sm"
          class="art-new__input"
          placeholder={t("config.search")}
          onInput={setQuery}
        />
      </div>
      <Show when={total() > 0} fallback={<p class="art-hint">{t("site.configEmpty")}</p>}>
        <Show when={visible().length > 0} fallback={<p class="art-hint">{t("config.noMatch")}</p>}>
          <div style={CARD_GRID}>
            <For each={visible()}>
              {(entry) => (
                <ConfigCard
                  entry={entry}
                  root={props.root}
                  onSaved={() => void refetch()}
                  onEditFile={props.onEditFile}
                />
              )}
            </For>
          </div>
        </Show>
      </Show>
    </>
  );
}
