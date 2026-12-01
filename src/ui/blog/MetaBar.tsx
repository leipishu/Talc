import { For, Show, createSignal } from "solid-js";
import { useMode } from "../../app/modes/context";
import { replaceDoc } from "../../app/modes/store";
import { t } from "../../i18n";
import {
  nowStamp,
  parseFields,
  readList,
  readText,
  setField,
  splitFrontMatter,
  type Field,
  type FieldValue,
} from "../../doc/frontmatter";
import { ChipInput } from "../ChipInput";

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

function TitleRow(props: {
  value: string;
  open: boolean;
  onInput: (value: string) => void;
  onToggle: () => void;
}) {
  return (
    <div class="meta__head">
      <input
        class="meta__title"
        value={props.value}
        placeholder={t("meta.titlePlaceholder")}
        spellcheck={false}
        onInput={(event) => props.onInput(event.currentTarget.value)}
      />
      <button class="meta__toggle" onClick={props.onToggle}>
        {props.open ? t("meta.collapseProps") : t("meta.allProps")}
      </button>
    </div>
  );
}

function ChipsRow(props: {
  date: string;
  categories: string[];
  tags: string[];
  draft: boolean;
  onWrite: (key: string, value: FieldValue) => void;
}) {
  return (
    <div class="meta__row">
      <label class="meta__field">
        <span>{t("meta.date")}</span>
        <input
          value={props.date}
          placeholder="2026-01-01"
          onChange={(event) => props.onWrite("date", event.currentTarget.value)}
        />
      </label>
      <div class="meta__field">
        <span>{t("meta.categories")}</span>
        <ChipInput
          values={props.categories}
          placeholder={t("meta.add")}
          onChange={(next) => props.onWrite("categories", next)}
        />
      </div>
      <div class="meta__field">
        <span>{t("meta.tags")}</span>
        <ChipInput
          values={props.tags}
          placeholder={t("meta.add")}
          onChange={(next) => props.onWrite("tags", next)}
        />
      </div>
      <button
        class="meta__state"
        classList={{ "is-draft": props.draft }}
        onClick={() => props.onWrite("draft", props.draft ? "false" : "true")}
      >
        {props.draft ? t("meta.draft") : t("meta.published")}
      </button>
    </div>
  );
}

function FieldsGrid(props: { fields: Field[]; onWrite: (key: string, value: FieldValue) => void }) {
  const [newKey, setNewKey] = createSignal("");

  const add = () => {
    const key = newKey().trim();
    if (!key) return;
    props.onWrite(key, "");
    setNewKey("");
  };

  return (
    <div class="meta__grid">
      <For each={props.fields}>
        {(field) => (
          <label class="meta__cell">
            <span>{field.key}</span>
            <input
              value={asText(field.value)}
              onChange={(event) =>
                props.onWrite(field.key, asValue(field.value, event.currentTarget.value))
              }
            />
          </label>
        )}
      </For>
      <label class="meta__cell meta__cell--new">
        <span>{t("meta.newField")}</span>
        <input
          value={newKey()}
          placeholder={t("meta.newFieldPlaceholder")}
          onInput={(event) => setNewKey(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") add();
          }}
        />
      </label>
    </div>
  );
}

/** 文章抬头：标题、常用字段，以及展开后的全部 front-matter。 */
export function MetaBar() {
  const ctx = useMode();
  const [open, setOpen] = createSignal(false);

  const front = () => splitFrontMatter(ctx.text());
  const read = (key: string) => readText(ctx.text(), key);
  const write = (key: string, value: FieldValue) => replaceDoc(setField(ctx.text(), key, value));

  const create = () => {
    const heading = /^#\s+(.+)$/m.exec(front().body)?.[1]?.trim();
    replaceDoc(
      `---\ntitle: ${heading ?? "无标题"}\ndate: ${nowStamp()}\n---\n\n${front().body.trimStart()}`,
    );
  };

  return (
    <Show when={ctx.session.view !== "source"}>
      <Show
        when={front().present}
        fallback={
          <div class="meta meta--empty">
            <span>{t("meta.empty")}</span>
            <button class="btn btn--tiny" onClick={create}>
              {t("meta.addFront")}
            </button>
          </div>
        }
      >
        <section class="meta" classList={{ "is-open": open() }}>
          <TitleRow
            value={read("title")}
            open={open()}
            onInput={(value) => write("title", value)}
            onToggle={() => setOpen(!open())}
          />
          <ChipsRow
            date={read("date")}
            categories={readList(ctx.text(), "categories")}
            tags={readList(ctx.text(), "tags")}
            draft={read("draft") === "true"}
            onWrite={write}
          />
          <Show when={open()}>
            <FieldsGrid fields={parseFields(front().inner)} onWrite={write} />
          </Show>
        </section>
      </Show>
    </Show>
  );
}
