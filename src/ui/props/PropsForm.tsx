import { For, Show, createSignal, type JSX } from "solid-js";
import { useMode } from "../../app/modes/context";
import { focusPane, paneText, replaceDocIn, viewFor } from "../../app/modes/store";
import { vault } from "../../app/vault";
import {
  fieldsOf,
  normalizeStamp,
  nowStamp,
  readField,
  removeField,
  setField,
  splitFrontMatter,
  type FieldValue,
} from "../../doc/frontmatter";
import { fieldsForSite, type FieldSpec } from "../../doc/fields";
import type { LeafId } from "../../app/modes/types";
import { t } from "../../i18n";
import { AutoComplete } from "../AutoComplete";
import { ChipInput } from "../ChipInput";
import { IconImage, IconPlus, IconX } from "../icons";
import { Button } from "../kit/core/Button";
import { WordCountButton } from "../wordCount/WordCountButton";
import { coverJump } from "./coverJump";

function asText(value: FieldValue | undefined): string {
  if (value === undefined) return "";
  return Array.isArray(value) ? value.join(", ") : value;
}

function asList(value: FieldValue | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : value ? [value] : [];
}

function isOn(value: FieldValue | undefined): boolean {
  return typeof value === "string" && /^(true|yes|1)$/i.test(value.trim());
}

interface RowProps {
  label: string;
  onRemove?: () => void;
  /** 封面字段：跳到封面工作台并定位当前文章。 */
  onCover?: () => void;
  children: JSX.Element;
}

function Row(props: RowProps) {
  return (
    <div class="props__row">
      <span class="props__key" title={props.label}>
        {props.label}
      </span>
      <div class="props__val props__val--inline">
        <div class="props__control">{props.children}</div>
        <Show when={props.onCover}>
          {(open) => (
            <button class="props__del" title={t("covers.openFromProps")} onClick={open()}>
              <IconImage size={11} />
            </button>
          )}
        </Show>
        <Show when={props.onRemove}>
          {(remove) => (
            <button class="props__del" title={t("props.remove")} onClick={remove()}>
              <IconX size={9} />
            </button>
          )}
        </Show>
      </div>
    </div>
  );
}

type Write = (next: FieldValue) => void;

function FlagControl(props: { field: string; value: FieldValue | undefined; write: Write }) {
  const on = () => isOn(props.value);
  const label = () => {
    if (props.field === "draft") return on() ? t("meta.draft") : t("meta.published");
    return on() ? t("props.on") : t("props.off");
  };
  return (
    <button
      class="props__state"
      classList={{ "is-draft": on() }}
      onClick={() => props.write(on() ? "false" : "true")}
    >
      {label()}
    </button>
  );
}

function DateControl(props: { value: FieldValue | undefined; write: Write }) {
  return (
    <div class="props__date">
      <input
        class="props__input props__input--date"
        value={asText(props.value)}
        placeholder={t("meta.datePlaceholder")}
        spellcheck={false}
        onChange={(event) => props.write(normalizeStamp(event.currentTarget.value))}
      />
      <button class="props__now" title={t("meta.now")} onClick={() => props.write(nowStamp())}>
        {t("meta.now")}
      </button>
    </div>
  );
}

function TextControl(props: { spec: FieldSpec; value: FieldValue | undefined; write: Write }) {
  if (props.spec.kind === "longtext") {
    return (
      <textarea
        class="props__input props__input--area"
        rows={2}
        value={asText(props.value)}
        onInput={(event) => props.write(event.currentTarget.value)}
      />
    );
  }
  return (
    <input
      class="props__input"
      value={asText(props.value)}
      inputMode={props.spec.kind === "number" ? "numeric" : undefined}
      spellcheck={false}
      onInput={(event) => props.write(event.currentTarget.value)}
    />
  );
}

/** 一个字段按类型出控件：日期带"现在"，列表出 chip，开关是胶囊按钮。 */
function Control(props: { spec: FieldSpec; value: FieldValue | undefined; write: Write }) {
  if (props.spec.kind === "list") {
    return (
      <ChipInput
        values={asList(props.value)}
        placeholder={t("meta.add")}
        onChange={(next) => props.write(next)}
      />
    );
  }
  if (props.spec.kind === "flag") {
    return <FlagControl field={props.spec.key} value={props.value} write={props.write} />;
  }
  if (props.spec.kind === "date") {
    return <DateControl value={props.value} write={props.write} />;
  }
  return <TextControl spec={props.spec} value={props.value} write={props.write} />;
}

/** 新增字段：字段名有站点建议，回车落一个空值，光标接着填。
 *  候选列表用自绘浮层（见 AutoComplete），不用系统 datalist——那个展开层
 *  在 WebView 里是浏览器默认样式，CSS 管不着。 */
function AddField(props: { keys: string[]; onAdd: (key: string) => void }) {
  const [draft, setDraft] = createSignal("");

  const add = (key: string) => {
    const next = key.trim();
    if (!next) return;
    props.onAdd(next);
    setDraft("");
  };

  return (
    <div class="props__row props__row--add">
      <span class="props__key props__key--muted">{t("props.addField")}</span>
      <div class="props__val props__val--inline">
        <AutoComplete
          class="props__input"
          value={draft()}
          suggestions={props.keys}
          placeholder={t("props.addFieldHint")}
          label={t("props.addField")}
          onChange={setDraft}
          onCommit={add}
        />
        <button class="props__del" title={t("props.addField")} onClick={() => add(draft())}>
          <IconPlus size={11} />
        </button>
      </div>
    </div>
  );
}

/** 属性区里的 Ctrl+Z 交给这一栏的编辑器：文本真相源在 CodeMirror，
 *  输入框自己的撤销栈只管一个 DOM 节点，撤了也不会写回文档。
 *  撤销命令按需取：属性条要在编辑器之前画出来，不该替它先把 CodeMirror 拉下来。 */
function undoKey(pane: LeafId, event: KeyboardEvent): void {
  if (!(event.ctrlKey || event.metaKey)) return;
  const key = event.key.toLowerCase();
  const redoStep = key === "y" || (key === "z" && event.shiftKey);
  if (key !== "z" && key !== "y") return;
  if (!viewFor(pane)) return;

  event.preventDefault();
  void import("@codemirror/commands").then((module) => {
    const view = viewFor(pane);
    if (!view) return;
    if (redoStep) module.redo(view);
    else module.undo(view);
  });
}

interface FieldWriter {
  read: (key: string) => FieldValue | undefined;
  write: (key: string, next: FieldValue) => void;
  drop: (key: string) => void;
}

function FieldRow(props: {
  spec: FieldSpec;
  writer: FieldWriter;
  removable: boolean;
  onCover?: () => void;
}) {
  const label = () => (props.spec.label ? t(props.spec.label) : props.spec.key);
  return (
    <Row
      label={label()}
      onRemove={props.removable ? () => props.writer.drop(props.spec.key) : undefined}
      onCover={props.onCover}
    >
      <Control
        spec={props.spec}
        value={props.writer.read(props.spec.key)}
        write={(next) => props.writer.write(props.spec.key, next)}
      />
    </Row>
  );
}

function ExtraRows(props: {
  keys: string[];
  writer: FieldWriter;
  onCover: (key: string) => (() => void) | undefined;
}) {
  return (
    <For each={props.keys}>
      {(key) => (
        <Row label={key} onRemove={() => props.writer.drop(key)} onCover={props.onCover(key)}>
          <Control
            spec={{ key, kind: "text" }}
            value={props.writer.read(key)}
            write={(next) => props.writer.write(key, next)}
          />
        </Row>
      )}
    </For>
  );
}

/** 还没有 front-matter 时的提示：按正文的一级标题建一份最小属性。 */
function EmptyState(props: { onCreate: () => void }) {
  return (
    <div class="props__empty">
      <p>{t("meta.empty")}</p>
      <Button size="sm" onClick={props.onCreate}>
        {t("meta.addFront")}
      </Button>
    </div>
  );
}

/** 还没有 front-matter 时按正文一级标题建一份最小属性。 */
function createFrontMatter(pane: LeafId, text: string): void {
  const body = splitFrontMatter(text).body;
  const heading = /^#\s+(.+)$/m.exec(body)?.[1]?.trim();
  replaceDocIn(
    pane,
    `---\ntitle: ${heading ?? t("meta.titlePlaceholder")}\ndate: ${nowStamp()}\n---\n\n${body.trimStart()}`,
  );
}

/** front-matter 的表单本体：两栏属性条与笔记右栏共用这一份。
 *  pane 决定改哪一篇：副栏的表单不能写到主栏去。 */
export function PropsForm(props: { leafId?: LeafId }) {
  const ctx = useMode();
  const pane = () => props.leafId ?? focusPane(ctx.id);
  const text = () => paneText(ctx.id, pane());
  const site = () => vault()?.site?.id ?? null;
  const front = () => splitFrontMatter(text());
  const writer: FieldWriter = {
    read: (key) => readField(text(), key),
    write: (key, next) => replaceDocIn(pane(), setField(text(), key, next)),
    drop: (key) => replaceDocIn(pane(), removeField(text(), key)),
  };
  const cover = (key: string) => coverJump(ctx.id, ctx.session.root, pane(), key);
  const specs = () => fieldsForSite(site());
  const fields = () => fieldsOf(text());
  const known = () => new Set(specs().map((spec) => spec.key));
  const present = () => new Set(fields().map((field) => field.key));
  const core = () => specs().filter((spec) => spec.core);
  const optional = () => specs().filter((spec) => !spec.core && present().has(spec.key));
  const extra = () =>
    fields()
      .filter((field) => !known().has(field.key))
      .map((field) => field.key);
  const addable = () =>
    specs()
      .filter((spec) => !present().has(spec.key))
      .map((spec) => spec.key);
  return (
    <div class="props" onKeyDown={(event) => undoKey(pane(), event)}>
      <Show
        when={front().present}
        fallback={<EmptyState onCreate={() => createFrontMatter(pane(), text())} />}
      >
        <For each={core()}>
          {(spec) => (
            <FieldRow
              spec={spec}
              writer={writer}
              removable={spec.key !== "title"}
              onCover={cover(spec.key)}
            />
          )}
        </For>

        <Show when={optional().length + extra().length > 0}>
          <div class="props__sub">{t("meta.other")}</div>
          <For each={optional()}>
            {(spec) => <FieldRow spec={spec} writer={writer} removable onCover={cover(spec.key)} />}
          </For>
          <ExtraRows keys={extra()} writer={writer} onCover={cover} />
        </Show>

        <AddField keys={addable()} onAdd={(key) => writer.write(key, "")} />

        <div class="props__foot">
          <WordCountButton text={text} class="props__foot-btn" />
        </div>
      </Show>
    </div>
  );
}
