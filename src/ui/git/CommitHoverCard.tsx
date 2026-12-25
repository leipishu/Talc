import { Show, createResource } from "solid-js";
import { Portal } from "solid-js/web";
import { locale, t } from "../../i18n";
import { gitCommitDetail, openExternal, type CommitDetail, type GraphRow } from "../../ipc";
import { IconCalendar, IconGlobe } from "../icons";
import type { Git } from "./useGit";

const WIDTH = 360;
const cache = new Map<string, CommitDetail>();

function loadDetail(root: string | null, hash: string): Promise<CommitDetail | null> {
  if (!root) return Promise.resolve(null);
  const key = `${root}\u0000${hash}`;
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  return gitCommitDetail(root, hash)
    .then((detail) => {
      if (cache.size > 64) cache.clear();
      cache.set(key, detail);
      return detail;
    })
    .catch(() => null);
}

function relativeTime(seconds: number): string {
  const diff = seconds * 1000 - Date.now();
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: "auto" });
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  const week = 7 * day;
  const month = 30 * day;
  const year = 365 * day;
  if (abs < minute) return rtf.format(Math.round(diff / 1000), "second");
  if (abs < hour) return rtf.format(Math.round(diff / minute), "minute");
  if (abs < day) return rtf.format(Math.round(diff / hour), "hour");
  if (abs < week) return rtf.format(Math.round(diff / day), "day");
  if (abs < month) return rtf.format(Math.round(diff / week), "week");
  if (abs < year) return rtf.format(Math.round(diff / month), "month");
  return rtf.format(Math.round(diff / year), "year");
}

function fullDate(seconds: number): string {
  return new Intl.DateTimeFormat(locale(), { dateStyle: "long", timeStyle: "short" }).format(
    new Date(seconds * 1000),
  );
}

function githubSlug(url: string): string | null {
  const trimmed = url.trim().replace(/\.git$/i, "");
  const https = /^https?:\/\/(?:[^@/]+@)?github\.com\/(.+)$/i.exec(trimmed);
  if (https?.[1]) return https[1];
  const ssh = /^git@github\.com:(.+)$/i.exec(trimmed);
  return ssh?.[1] ?? null;
}

function AuthorLine(props: { row: GraphRow }) {
  const initial = () => Array.from(props.row.commit.author.trim())[0] ?? "?";
  return (
    <div style={{ display: "flex", "align-items": "center", gap: "8px", "min-width": "0" }}>
      <span
        style={{
          flex: "none",
          width: "22px",
          height: "22px",
          display: "grid",
          "place-items": "center",
          "border-radius": "50%",
          background: "var(--accent-soft)",
          color: "var(--accent)",
          "font-size": "var(--fs-meta)",
          "font-weight": "600",
        }}
      >
        {initial()}
      </span>
      <span
        style={{
          "font-weight": "600",
          overflow: "hidden",
          "text-overflow": "ellipsis",
          "white-space": "nowrap",
        }}
      >
        {props.row.commit.author}
      </span>
      <span
        style={{
          flex: "none",
          display: "inline-flex",
          "align-items": "center",
          gap: "4px",
          color: "var(--text-3)",
          "font-size": "var(--fs-meta)",
        }}
      >
        <IconCalendar size={11} />
        {relativeTime(props.row.commit.time)} ({fullDate(props.row.commit.time)})
      </span>
    </div>
  );
}

function MessageBlock(props: { subject: string; body: string }) {
  return (
    <div
      style={{
        display: "flex",
        "flex-direction": "column",
        gap: "4px",
        "max-height": "132px",
        overflow: "hidden",
      }}
    >
      <div style={{ "font-weight": "500", "line-height": "1.45", "word-break": "break-word" }}>
        {props.subject}
      </div>
      <Show when={props.body}>
        <div
          style={{
            color: "var(--text-2)",
            "font-size": "var(--fs-meta)",
            "line-height": "1.5",
            "white-space": "pre-wrap",
            "word-break": "break-word",
          }}
        >
          {props.body}
        </div>
      </Show>
    </div>
  );
}

function StatsLine(props: { detail: CommitDetail | null | undefined }) {
  const stats = () => {
    const files = props.detail?.files ?? [];
    return files.reduce((sum, file) => ({ add: sum.add + file.add, del: sum.del + file.del }), {
      add: 0,
      del: 0,
    });
  };
  return (
    <Show
      when={props.detail}
      fallback={
        <div style={{ color: "var(--text-3)", "font-size": "var(--fs-meta)" }}>
          {t("git.tooltipLoading")}
        </div>
      }
    >
      {(value) => (
        <div
          style={{
            display: "flex",
            "flex-wrap": "wrap",
            gap: "6px",
            "font-size": "var(--fs-meta)",
            color: "var(--text-2)",
          }}
        >
          <span>{t("git.tooltipFiles", { n: value().files.length })}</span>
          <span style={{ color: "var(--diff-add)" }}>
            {t("git.tooltipAdd", { n: stats().add })}
          </span>
          <span style={{ color: "var(--diff-del)" }}>
            {t("git.tooltipDel", { n: stats().del })}
          </span>
        </div>
      )}
    </Show>
  );
}

function FooterLine(props: { short: string; url: string | null }) {
  return (
    <div
      style={{
        display: "flex",
        "align-items": "center",
        gap: "10px",
        "font-size": "var(--fs-meta)",
        color: "var(--text-3)",
        "font-family": "var(--font-mono)",
      }}
    >
      <span>{props.short}</span>
      <Show when={props.url}>
        {(url) => (
          <button
            type="button"
            style={{
              display: "inline-flex",
              "align-items": "center",
              gap: "4px",
              padding: "0",
              border: "0",
              background: "transparent",
              color: "var(--accent)",
              "font-family": "var(--font-ui)",
              "font-size": "var(--fs-meta)",
              cursor: "pointer",
            }}
            onClick={() => void openExternal(url()).catch(() => undefined)}
          >
            <IconGlobe size={11} />
            {t("git.openOnGithub")}
          </button>
        )}
      </Show>
    </div>
  );
}

/** 悬停提交的详情浮窗：作者、时间、标题与正文、增删统计、短哈希与 GitHub 链接。 */
export function CommitHoverCard(props: {
  row: GraphRow;
  rect: DOMRect;
  git: Git;
  onStay: () => void;
  onLeave: () => void;
}) {
  const [detail] = createResource(
    () => props.row.commit.hash,
    (hash) => loadDetail(props.git.root(), hash),
  );
  const github = () => {
    const remotes = props.git.refs()?.remotes ?? [];
    const remote = remotes.find((item) => item.name === "origin") ?? remotes[0];
    if (!remote) return null;
    const slug = githubSlug(remote.push_url || remote.url);
    return slug ? `https://github.com/${slug}/commit/${props.row.commit.hash}` : null;
  };
  const below = () => props.rect.bottom + 240 < window.innerHeight;
  const position = () =>
    below()
      ? { top: `${props.rect.bottom + 6}px` }
      : { bottom: `${window.innerHeight - props.rect.top + 6}px` };
  const left = () =>
    Math.min(Math.max(8, props.rect.left + 20), Math.max(8, window.innerWidth - WIDTH - 8));

  return (
    <Portal>
      <div
        role="tooltip"
        onMouseEnter={() => props.onStay()}
        onMouseLeave={() => props.onLeave()}
        style={{
          position: "fixed",
          ...position(),
          left: `${left()}px`,
          width: `${WIDTH}px`,
          "max-width": "calc(100vw - 16px)",
          padding: "10px 12px",
          display: "flex",
          "flex-direction": "column",
          gap: "8px",
          border: "1px solid var(--stroke)",
          "border-radius": "var(--r-md)",
          background: "var(--bg-elevated)",
          "box-shadow": "var(--shadow-2)",
          "z-index": "var(--z-ctx)",
          "font-size": "var(--fs-ui)",
          color: "var(--text-1)",
        }}
      >
        <AuthorLine row={props.row} />
        <MessageBlock subject={props.row.commit.subject} body={detail()?.body ?? ""} />
        <StatsLine detail={detail()} />
        <FooterLine short={props.row.commit.short} url={github()} />
      </div>
    </Portal>
  );
}
