import { For, Show, createSignal, type JSX } from "solid-js";
import { useMode } from "../app/modes/context";
import { replaceDoc } from "../app/modes/store";
import { countWords } from "../app/text";
import { t } from "../i18n";
import {
  fieldsOf,
  normalizeStamp,
  nowStamp,
  readList,
  readText,
  setField,
  splitFrontMatter,
  type Field,
  type FieldValue,
} from "../doc/frontmatter";
import { ChipInput } from "./ChipInput";
import { IconPlus, IconX } from "./icons";

function asText(value: FieldValue): string {
  return Array.isArray(value) ? value.join(", ") : value;
}

function asValue(original: FieldValue, raw: string): FieldValue {
  if (!Array.isArray(original)) return raw;
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function Row(props: { label: string; children: JSX.Element }) {
  return (
    <div class="props__row">
      <span class="props__key">{props.label}</span>
      <div class="props__val">{props.children}</div>
    </div>
  );
}

/** 常用字段：日期、分类、标签、状态。四个都在一行里也放不下，所以竖排。 */
function CommonFields(props: {
  value: (key: string) => string;
  list: (key: string) => string[];
  write: (key: string, next: FieldValue) => void;
}) {
  const draft = () => props.value("draft") === "true";

  return (
    <>
      {/* 不用原生 datetime-local：它的日历弹层是系统画的，跟着 WebView 走，
          深色主题下经常是一块白板，外面这圈样式也压不住它。 */}
      <Row label={t("meta.date")}>
        <div class="props__val props__val--inline">
          <input
            class="props__input props__input--date"
            value={props.value("date")}
            placeholder={t("meta.datePlaceholder")}
            spellcheck={false}
            onChange={(event) => props.write("date", normalizeStamp(event.currentTarget.value))}
          />
          <button
            class="props__now"
            title={t("meta.now")}
            onClick={() => props.write("date", nowStamp())}
          >
            {t("meta.now")}
          </button>
        </div>
      </Row>

      <Row label={t("meta.categories")}>
        <ChipInput
          values={props.list("categories")}
          placeholder={t("meta.add")}
          onChange={(next) => props.write("categories", next)}
        />
      </Row>

      <Row label={t("meta.tags")}>
        <ChipInput
          values={props.list("tags")}
          placeholder={t("meta.add")}
          onChange={(next) => props.write("tags", next)}
        />
      </Row>

      <Row label={t("props.state")}>
        <button
          class="props__state"
          classList={{ "is-draft": draft() }}
          onClick={() => props.write("draft", draft() ? "false" : "true")}
        >
          {draft() ? t("meta.draft") : t("meta.published")}
        </button>
      </Row>
    </>
  );
}

/** 新增字段：写个键名回车即可，值留空等着填。 */
function NewFieldRow(props: { onAdd: (key: string) => void }) {
  const [draft, setDraft] = createSignal("");

  const add = () => {
    const key = draft().trim();
    if (!key) return;
    props.onAdd(key);
    setDraft("");
  };

  return (
    <div class="props__row">
      <span class="props__key props__key--muted">{t("meta.newField")}</span>
      <div class="props__val props__val--inline">
        <input
          class="props__input"
          value={draft()}
          placeholder={t("meta.newFieldPlaceholder")}
          onInput={(event) => setDraft(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
        />
        <button class="props__del" title={t("meta.newField")} onClick={add}>
          <IconPlus size={11} />
        </button>
      </div>
    </div>
  );
}

/** 其余字段：一行一个，右边可以删，最后一行是新增。 */
function ExtraFields(props: {
  fields: Field[];
  write: (key: string, next: FieldValue) => void;
  remove: (key: string) => void;
}) {
  return (
    <div class="props__extra">
      <div class="props__sub">{t("meta.other")}</div>
      <For each={props.fields}>
        {(field) => (
          <div class="props__row">
            <span class="props__key" title={field.key}>
              {field.key}
            </span>
            <div class="props__val props__val--inline">
              <input
                class="props__input"
                value={asText(field.value)}
                onChange={(event) =>
                  props.write(field.key, asValue(field.value, event.currentTarget.value))
                }
              />
              <button
                class="props__del"
                title={t("props.remove")}
                onClick={() => props.remove(field.key)}
              >
                <IconX size={9} />
              </button>
            </div>
          </div>
        )}
      </For>
      <NewFieldRow onAdd={(key) => props.write(key, "")} />
    </div>
  );
}

/** 标题行：提交式写入，回车即落。 */
function TitleField(props: { value: string; write: (value: string) => void }) {
  return (
    <label class="props__title">
      <input
        value={props.value}
        placeholder={t("meta.titlePlaceholder")}
        spellcheck={false}
        onChange={(event) => props.write(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

/** front-matter 的唯一编辑器：标题栏浮层和笔记右栏共用这一份。 */
export function PropsPanel() {
  const ctx = useMode();
  const [showAll, setShowAll] = createSignal(false);

  const front = () => splitFrontMatter(ctx.text());
  const read = (key: string) => readText(ctx.text(), key);
  const list = (key: string) => readList(ctx.text(), key);
  const write = (key: string, value: FieldValue) => replaceDoc(setField(ctx.text(), key, value));

  /** 删字段：把这个键整行拿掉，其它行原样保留。 */
  const remove = (key: string) => {
    const inner = front()
      .inner.split(/\r?\n/)
      .filter((line) => !new RegExp(`^\\s*${key}\\s*:`).test(line))
      .join("\n");
    replaceDoc(`---\n${inner}\n---\n${front().body}`);
  };

  const create = () => {
    const heading = /^#\s+(.+)$/m.exec(front().body)?.[1]?.trim();
    replaceDoc(
      `---\ntitle: ${heading ?? t("article.untitled")}\ndate: ${nowStamp()}\n---\n\n${front().body.trimStart()}`,
    );
  };

  return (
    <Show
      when={front().present}
      fallback={
        <div class="props__empty">
          <p>{t("meta.empty")}</p>
          <button class="btn btn--tiny" onClick={create}>
            {t("meta.addFront")}
          </button>
        </div>
      }
    >
      <div class="props">
        <TitleField value={read("title")} write={(value) => write("title", value)} />

        <CommonFields value={read} list={list} write={write} />

        <button class="props__more" onClick={() => setShowAll(!showAll())}>
          {showAll() ? t("meta.collapseProps") : t("meta.allProps")}
          <span class="props__count">{fieldsOf(ctx.text()).length}</span>
        </button>

        <Show when={showAll()}>
          <ExtraFields fields={fieldsOf(ctx.text())} write={write} remove={remove} />
        </Show>

        <div class="props__foot">{t("status.words", { count: countWords(ctx.text()) })}</div>
      </div>
    </Show>
  );
}
