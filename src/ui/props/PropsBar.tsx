import { For, Show, createMemo } from "solid-js";
import {
  currentMode,
  focusPane,
  leafIds,
  paneTab,
  paneText,
  sessions,
  tabName,
} from "../../app/modes/store";
import type { LeafId } from "../../app/modes/types";
import { propsOpen, setPropsOpen, setSplitPropsOpen, splitPropsOpen } from "../../app/store";
import { t } from "../../i18n";
import { fieldsOf, splitFrontMatter, type FieldValue } from "../../doc/frontmatter";
import { IconChevronDown } from "../icons";
import { PropsForm } from "./PropsForm";

interface TitleLineProps {
  title: string;
  empty: boolean;
  draft: boolean;
  open: boolean;
  onToggle: () => void;
}

/** 第一行：标题 + 草稿徽章 + 展开/收起 + 副栏的关闭按钮。 */
function TitleLine(props: TitleLineProps) {
  return (
    <span class="propsbar__line">
      <span class="propsbar__title" classList={{ "is-empty": props.empty }}>
        {props.title}
      </span>
      <Show when={props.draft}>
        <span class="propsbar__badge">{t("meta.draft")}</span>
      </Show>
      <span class="propsbar__spacer" />
      <span class="propsbar__hint">{props.open ? t("props.collapse") : t("props.edit")}</span>
      <IconChevronDown size={11} />
    </span>
  );
}

/** 第二行：日期与前几个标签。没有就整行不出现。 */
function MetaLine(props: { date: string; tags: string[] }) {
  return (
    <span class="propsbar__line propsbar__line--meta">
      <Show when={props.date}>
        <span class="propsbar__meta">{props.date}</span>
      </Show>
      <For each={props.tags.slice(0, 4)}>{(tag) => <span class="propsbar__tag">{tag}</span>}</For>
      <Show when={props.tags.length > 4}>
        <span class="propsbar__meta">+{props.tags.length - 4}</span>
      </Show>
    </span>
  );
}

interface Meta {
  present: boolean;
  title: string;
  date: string;
  tags: string[];
  draft: boolean;
}

/** 一次把属性条要的字段全取出来。
 *  以前是每个字段各调一次 readText/readList，正文一变就要扫七八遍
 *  front-matter；现在一个 memo 只解析一次，其余都是读缓存。 */
function readMeta(source: string): Meta {
  const fields = fieldsOf(source);
  const value = (key: string): FieldValue | undefined =>
    fields.find((field) => field.key === key)?.value;
  const textOf = (key: string): string => {
    const item = value(key);
    return typeof item === "string" ? item : "";
  };
  const listOf = (key: string): string[] => {
    const item = value(key);
    if (Array.isArray(item)) return item;
    return typeof item === "string" && item ? [item] : [];
  };

  const tags = listOf("tags");
  return {
    present: splitFrontMatter(source).present,
    title: textOf("title"),
    date: textOf("date") || textOf("pubDate"),
    tags: tags.length > 0 ? tags : listOf("categories"),
    draft: /^(true|yes|1)$/i.test(textOf("draft")),
  };
}

/** 正文顶部的属性条：折叠时两行摘要，点开就地变成表单。
 *  两栏各有一份，各自编辑自己那一篇；展开状态也各自独立。 */
export function PropsBar(props: { leafId?: LeafId }) {
  const id = () => currentMode();
  const pane = () => props.leafId ?? focusPane(id() ?? "blog");

  const text = () => {
    const mode = id();
    return mode ? paneText(mode, pane()) : "";
  };
  // 第一叶用主栏那份开合状态，其余叶子共用副栏那份：两栏各收各的，不再串
  const first = () => {
    const mode = id();
    return mode ? (leafIds(mode)[0] ?? "main") : "main";
  };
  const open = () => (pane() === first() ? propsOpen() : splitPropsOpen());
  const toggle = () => (pane() === first() ? setPropsOpen(!open()) : setSplitPropsOpen(!open()));

  const meta = createMemo(() => readMeta(text()));

  /** 没有 title 字段时退回文件名：文件名不随正文变化，所以单独算。 */
  const fallbackTitle = () => {
    const mode = id();
    if (!mode) return "";
    const tab = sessions[mode].tabs.find((item) => item.id === paneTab(mode, pane()));
    return tab ? tabName(tab).replace(/\.mdx?$/i, "") : "";
  };
  const title = () => meta().title || fallbackTitle();

  return (
    <div class="propsbar" classList={{ "is-open": open() }}>
      <div
        class="propsbar__summary"
        role="button"
        tabIndex={0}
        aria-expanded={open()}
        title={open() ? t("props.collapse") : t("props.expand")}
        onClick={toggle}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          toggle();
        }}
      >
        <TitleLine
          title={meta().present ? title() || t("meta.titlePlaceholder") : t("props.empty")}
          empty={!meta().present}
          draft={meta().draft}
          open={open()}
          onToggle={toggle}
        />
        <Show when={meta().present && (meta().date !== "" || meta().tags.length > 0)}>
          <MetaLine date={meta().date} tags={meta().tags} />
        </Show>
      </div>

      <Show when={open()}>
        <div class="propsbar__body">
          <PropsForm leafId={pane()} />
        </div>
      </Show>
    </div>
  );
}
