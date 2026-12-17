import { fetchProfile, fetchThread, type GithubLink, type ThreadDetails } from "../ext/github";
import { t } from "../i18n";

/** GitHub 悬停名片：用户资料与 issue/PR 详情。全部用内联样式，
 *  不新增应用 CSS 类，避免把悬停卡片塞进样式棘轮。 */

function nameBlock(login: string): {
  names: HTMLElement;
  name: HTMLElement;
  handle: HTMLElement;
} {
  const names = document.createElement("div");
  names.style.cssText = "display:flex;flex-direction:column;gap:2px;min-width:0;line-height:1.35";
  const name = document.createElement("strong");
  name.style.cssText =
    "font-size:14px;font-weight:650;color:var(--text-1);overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
  name.textContent = `@${login}`;
  const handle = document.createElement("span");
  handle.style.cssText =
    "font-size:12px;color:var(--text-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
  handle.textContent = "GitHub";
  names.append(name, handle);
  return { names, name, handle };
}

function avatarBox(login: string): HTMLElement {
  const avatar = document.createElement("span");
  avatar.style.cssText = [
    "width:40px",
    "height:40px",
    "flex:none",
    "display:flex",
    "align-items:center",
    "justify-content:center",
    "border-radius:50%",
    "overflow:hidden",
    "font-size:15px",
    "font-weight:600",
    "color:var(--accent)",
    "background:color-mix(in srgb, var(--accent) 14%, var(--bg-inset))",
    "box-shadow:0 0 0 1px var(--stroke)",
    "user-select:none",
  ].join(";");
  avatar.textContent = login.slice(0, 1).toUpperCase();

  return avatar;
}

function footerLink(href: string): HTMLAnchorElement {
  const link = document.createElement("a");
  link.style.cssText = [
    "display:flex",
    "align-items:center",
    "justify-content:space-between",
    "gap:8px",
    "padding-top:8px",
    "border-top:1px solid var(--stroke)",
    "font-size:11px",
    "color:var(--accent)",
    "text-decoration:none",
  ].join(";");
  link.href = href;
  // 悬停名片是临时 UI，不是文档正文：点一下就打开，不受 Ctrl+左键约束
  link.dataset.linkOpen = "plain";

  const url = document.createElement("span");
  url.style.cssText = "overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
  url.textContent = href;
  const arrow = document.createElement("span");
  arrow.style.cssText = "flex:none;opacity:0.7";
  arrow.textContent = "↗";
  link.append(url, arrow);
  return link;
}

function userCard(login: string): HTMLElement {
  const box = document.createElement("div");
  box.style.cssText =
    "display:flex;flex-direction:column;gap:10px;width:284px;padding:12px 14px;box-sizing:border-box";

  const head = document.createElement("div");
  head.style.cssText = "display:flex;align-items:center;gap:11px;min-width:0";
  const avatar = avatarBox(login);
  const { names, name, handle } = nameBlock(login);
  head.append(avatar, names);

  const bio = document.createElement("p");
  bio.style.cssText = [
    "margin:0",
    "font-size:12px",
    "line-height:1.55",
    "color:var(--text-2)",
    "display:-webkit-box",
    "-webkit-line-clamp:2",
    "-webkit-box-orient:vertical",
    "overflow:hidden",
  ].join(";");
  bio.textContent = t("editor.mention.loading");

  box.append(head, bio, footerLink(`https://github.com/${login}`));
  void fetchProfile(login).then((profile) => {
    if (!profile) {
      bio.textContent = t("editor.mention.offline");
      return;
    }
    if (profile.avatar) {
      const image = document.createElement("img");
      image.alt = "";
      image.src = profile.avatar;
      image.style.cssText = "display:block;width:100%;height:100%;object-fit:cover";
      image.addEventListener("load", () => avatar.replaceChildren(image));
    }
    if (profile.name) name.textContent = profile.name;
    handle.textContent = `@${profile.login}`;
    bio.textContent = profile.bio ?? t("editor.mention.empty");
  });
  return box;
}

function stateLabel(details: ThreadDetails): string {
  if (details.merged) return t("editor.github.merged");
  if (details.draft) return t("editor.github.draft");
  return details.state === "closed" ? t("editor.github.closed") : t("editor.github.open");
}

interface IssueCardParts {
  badge: HTMLElement;
  title: HTMLElement;
  state: HTMLElement;
  meta: HTMLElement;
  time: HTMLElement;
  extra: HTMLElement;
  body: HTMLElement;
  labels: HTMLElement;
  footer: HTMLAnchorElement;
}

function issueHead(link: GithubLink): {
  head: HTMLElement;
  badge: HTMLElement;
  title: HTMLElement;
  state: HTMLElement;
} {
  const head = document.createElement("div");
  head.style.cssText = "display:flex;align-items:flex-start;gap:8px;min-width:0";
  const badge = document.createElement("span");
  badge.style.cssText =
    "flex:none;padding:2px 7px;border-radius:999px;font-size:11px;font-weight:650;color:var(--accent);background:var(--accent-soft)";
  badge.textContent = t("editor.github.thread");
  const title = document.createElement("strong");
  title.style.cssText = [
    "min-width:0",
    "font-size:15px",
    "font-weight:650",
    "line-height:1.35",
    "color:var(--text-1)",
    "display:-webkit-box",
    "-webkit-line-clamp:2",
    "-webkit-box-orient:vertical",
    "overflow:hidden",
  ].join(";");
  title.textContent = link.label;
  const state = document.createElement("span");
  state.style.cssText = "flex:none;margin-left:auto;font-size:11px;color:var(--text-3)";
  head.append(badge, title, state);
  return { head, badge, title, state };
}

function addLabels(container: HTMLElement, labels: string[]): void {
  for (const name of labels) {
    const tag = document.createElement("span");
    tag.style.cssText =
      "padding:1px 6px;border-radius:999px;font-size:11px;color:var(--text-2);background:var(--bg-inset)";
    tag.textContent = name;
    container.append(tag);
  }
}

function dayOf(value: string | null): string {
  return value ? value.slice(0, 10) : "";
}

function timeText(details: ThreadDetails): string {
  const parts: string[] = [];
  if (details.createdAt) {
    parts.push(t("editor.github.created", { date: dayOf(details.createdAt) }));
  }
  if (details.mergedAt) {
    parts.push(t("editor.github.mergedAt", { date: dayOf(details.mergedAt) }));
  } else if (details.updatedAt) {
    parts.push(t("editor.github.updated", { date: dayOf(details.updatedAt) }));
  }
  return parts.join(" · ");
}

function extraText(details: ThreadDetails): string {
  if (details.kind !== "pr") return "";
  const parts: string[] = [];
  if (details.base && details.head) {
    parts.push(t("editor.github.branches", { base: details.base, head: details.head }));
  }
  if (details.additions !== null && details.deletions !== null && details.changedFiles !== null) {
    parts.push(
      t("editor.github.changes", {
        additions: details.additions,
        deletions: details.deletions,
        files: details.changedFiles,
      }),
    );
  }
  return parts.join(" · ");
}

function applyThread(parts: IssueCardParts, details: ThreadDetails): void {
  parts.badge.textContent = details.kind === "pr" ? "PR" : "Issue";
  parts.title.textContent = details.title;
  parts.title.title = details.title;
  parts.state.textContent = stateLabel(details);
  parts.state.style.color =
    details.state === "closed" && !details.merged ? "var(--danger)" : "var(--accent)";
  parts.meta.textContent = [
    details.repo,
    details.author ? t("editor.github.author", { login: details.author }) : "",
    t("editor.github.comments", { count: details.comments }),
  ]
    .filter(Boolean)
    .join(" · ");

  const time = timeText(details);
  parts.time.textContent = time;
  parts.time.style.display = time ? "" : "none";
  const extra = extraText(details);
  parts.extra.textContent = extra;
  parts.extra.style.display = extra ? "" : "none";
  parts.body.textContent = details.body?.trim() || t("editor.github.noBody");
  parts.labels.style.display = details.labels.length ? "flex" : "none";
  addLabels(parts.labels, details.labels);
  parts.footer.href = details.url;
  const urlText = parts.footer.querySelector("span");
  if (urlText) urlText.textContent = details.url;
}

function issueCard(link: GithubLink): HTMLElement {
  const box = document.createElement("div");
  box.style.cssText =
    "display:flex;flex-direction:column;gap:9px;width:360px;padding:14px 16px;box-sizing:border-box";
  const { head, badge, title, state } = issueHead(link);
  const meta = document.createElement("span");
  meta.style.cssText = "font-size:12px;color:var(--text-2);line-height:1.5;word-break:break-all";
  meta.textContent = link.project
    ? `${link.project} · ${t("editor.github.loading")}`
    : t("editor.github.loading");
  const time = document.createElement("span");
  time.style.cssText = "display:none;font-size:11px;color:var(--text-3)";
  const extra = document.createElement("span");
  extra.style.cssText = "display:none;font-size:12px;color:var(--text-2)";
  const body = document.createElement("p");
  body.style.cssText = [
    "margin:0",
    "font-size:12px",
    "line-height:1.55",
    "color:var(--text-2)",
    "white-space:pre-wrap",
    "word-break:break-word",
    "display:-webkit-box",
    "-webkit-line-clamp:4",
    "-webkit-box-orient:vertical",
    "overflow:hidden",
  ].join(";");
  body.style.display = "none";
  const labels = document.createElement("div");
  labels.style.cssText = "display:none;flex-wrap:wrap;gap:4px";
  const footer = footerLink(link.href);
  box.append(head, meta, time, extra, body, labels, footer);

  const parts: IssueCardParts = { badge, title, state, meta, time, extra, body, labels, footer };
  void fetchThread(link.project ?? "", link.value).then((details) => {
    if (!details) {
      meta.textContent = [link.project, t("editor.github.offline")].filter(Boolean).join(" · ");
      return;
    }
    body.style.display = "-webkit-box";
    applyThread(parts, details);
  });
  return box;
}

export function cardFor(link: GithubLink): HTMLElement {
  return link.kind === "user" ? userCard(link.value) : issueCard(link);
}
