import { For, Show } from "solid-js";
import type { JSX } from "solid-js";
import { t } from "../../../i18n";
import type { ArticleCover, CoverIndex } from "../../../ipc";
import { Button } from "../../kit/core/Button";
import { Checkbox } from "../../kit/core/Checkbox";
import { Input } from "../../kit/core/Input";
import { CoverBadge } from "./CoverBadge";
import { CoverThumb } from "./CoverThumb";
import { coverSrc } from "./coverDisplay";
import { refuseText, writableField } from "./coverActions";

const clip: JSX.CSSProperties = {
  overflow: "hidden",
  "text-overflow": "ellipsis",
  "white-space": "nowrap",
};

const rowStyle: JSX.CSSProperties = {
  display: "flex",
  "align-items": "center",
  gap: "10px",
  width: "100%",
  padding: "8px 10px",
  border: "1px solid var(--stroke)",
  "border-radius": "var(--r-md)",
  background: "var(--bg-canvas)",
  "text-align": "left",
};

function AssignRow(props: {
  index: CoverIndex;
  article: ArticleCover;
  checked: boolean;
  onToggle: () => void;
}) {
  const field = () => writableField(props.index, props.article);
  return (
    <button
      type="button"
      class="ui-hit"
      role="checkbox"
      aria-checked={props.checked}
      aria-disabled={!field()}
      disabled={!field()}
      title={props.article.path}
      onClick={() => props.onToggle()}
      style={{
        ...rowStyle,
        cursor: field() ? "pointer" : "not-allowed",
        opacity: field() ? 1 : 0.55,
      }}
    >
      <Checkbox checked={props.checked} interactive={false} disabled={!field()} />
      <div style={{ width: "56px", flex: "none" }}>
        <CoverThumb
          src={coverSrc(props.article.effective)}
          alt={props.article.title}
          label={t("covers.noCover")}
          radius="var(--r-sm)"
        />
      </div>
      <div style={{ "min-width": "0", flex: "1" }}>
        <div style={{ "font-size": "var(--fs-ui)", color: "var(--text-1)", ...clip }}>
          {props.article.title || props.article.path}
        </div>
        <div style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)", ...clip }}>
          {props.article.path}
        </div>
      </div>
      <CoverBadge status={props.article.status} />
    </button>
  );
}

function OnlyNoneToggle(props: { value: boolean; onChange: (value: boolean) => void }) {
  return (
    <button
      type="button"
      class="ui-hit"
      role="checkbox"
      aria-checked={props.value}
      onClick={() => props.onChange(!props.value)}
      style={{
        display: "inline-flex",
        "align-items": "center",
        gap: "6px",
        height: "var(--ctl-h)",
        padding: "0 10px",
        border: "1px solid var(--stroke)",
        "border-radius": "var(--r-md)",
        background: "var(--bg-canvas)",
        "font-size": "var(--fs-meta)",
        color: "var(--text-2)",
        cursor: "pointer",
      }}
    >
      <Checkbox checked={props.value} interactive={false} />
      {t("covers.assignOnlyNone")}
    </button>
  );
}

export function AssignTop(props: {
  label: string;
  query: string;
  onQuery: (query: string) => void;
  onlyNone: boolean;
  onOnlyNone: (value: boolean) => void;
  onSelectAll: () => void;
}) {
  return (
    <>
      <div
        style={{
          "font-size": "var(--fs-meta)",
          color: "var(--text-2)",
          "word-break": "break-all",
          padding: "8px 10px",
          background: "var(--bg-inset)",
          "border-radius": "var(--r-sm)",
        }}
      >
        {props.label}
      </div>
      <div style={{ display: "flex", gap: "10px", "align-items": "center", "flex-wrap": "wrap" }}>
        <div style={{ flex: "1", "min-width": "160px" }}>
          <Input
            value={props.query}
            placeholder={t("covers.assignSearch")}
            onInput={props.onQuery}
            style={{ width: "100%" }}
          />
        </div>
        <OnlyNoneToggle value={props.onlyNone} onChange={props.onOnlyNone} />
        <Button size="md" appearance="ghost" onClick={() => props.onSelectAll()}>
          {t("covers.assignSelectAll")}
        </Button>
      </div>
    </>
  );
}

export function AssignList(props: {
  index: CoverIndex;
  articles: ArticleCover[];
  selected: Set<string>;
  onToggle: (path: string) => void;
}) {
  return (
    <Show
      when={props.articles.length > 0}
      fallback={
        <p class="art-hint" style={{ margin: "8px 0" }}>
          {t("covers.assignEmpty")}
        </p>
      }
    >
      <div
        style={{
          display: "flex",
          "flex-direction": "column",
          gap: "8px",
          "max-height": "340px",
          overflow: "auto",
          padding: "2px",
        }}
      >
        <For each={props.articles}>
          {(article) => (
            <AssignRow
              index={props.index}
              article={article}
              checked={props.selected.has(article.path)}
              onToggle={() => props.onToggle(article.path)}
            />
          )}
        </For>
      </div>
    </Show>
  );
}

function AssignFailures(props: { failed: { article: string; reason: string }[] }) {
  return (
    <Show when={props.failed.length > 0}>
      <div
        style={{
          display: "flex",
          "flex-direction": "column",
          gap: "2px",
          "max-height": "72px",
          overflow: "auto",
        }}
      >
        <For each={props.failed.slice(0, 6)}>
          {(item) => (
            <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-3)" }}>
              {item.article} — {refuseText(item.reason)}
            </span>
          )}
        </For>
      </div>
    </Show>
  );
}

export function AssignFooter(props: {
  count: number;
  error: string;
  failed: { article: string; reason: string }[];
  busy: boolean;
  onClose: () => void;
  onApply: () => void;
}) {
  return (
    <div
      style={{
        display: "flex",
        "flex-direction": "column",
        gap: "10px",
        padding: "12px 18px 16px",
        "border-top": "0.5px solid var(--stroke)",
      }}
    >
      <div style={{ display: "flex", gap: "10px", "align-items": "center", "flex-wrap": "wrap" }}>
        <span style={{ "font-size": "var(--fs-meta)", color: "var(--text-2)" }}>
          {t("covers.assignSummary", { count: props.count })}
        </span>
        <Show when={props.error}>
          <span style={{ "font-size": "var(--fs-meta)", color: "var(--danger)" }}>
            {props.error}
          </span>
        </Show>
      </div>
      <AssignFailures failed={props.failed} />
      <div style={{ display: "flex", gap: "10px", "justify-content": "flex-end" }}>
        <Button size="md" appearance="ghost" onClick={() => props.onClose()}>
          {t("covers.close")}
        </Button>
        <Button
          size="md"
          tone="accent"
          disabled={props.busy || props.count === 0}
          onClick={() => props.onApply()}
        >
          {t("covers.assignApply")}
        </Button>
      </div>
    </div>
  );
}
