import { hoverTooltip, type EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { markOf } from "./deco";
import type { Sink } from "./marks";
import { fetchProfile, profileUrl, scanMentions } from "../ext/github";
import { t } from "../i18n";

/** `@octocat` 在编辑器里按链接显示，悬停出一张名片。
 *
 *  与预览共用 `scanMentions`：同一段文字在两处必须是同一种东西，
 *  否则会出现"预览里是链接、编辑器里是普通文字"。 */

export function pushMentions(sink: Sink, claimed: (from: number, to: number) => boolean): void {
  const { state, out, clip } = sink;
  const first = state.doc.lineAt(clip.from).number;
  const last = state.doc.lineAt(Math.min(clip.to, state.doc.length)).number;

  for (let number = first; number <= last; number++) {
    const line = state.doc.line(number);
    if (!line.text.includes("@")) continue;
    for (const mention of scanMentions(line.text, line.from)) {
      if (claimed(mention.from, mention.to)) continue;
      out.push(markOf("cm-link cm-mention").range(mention.from, mention.to));
    }
  }
}

/** 名字 + 账号两行。账号在拿到资料前先占位成 "GitHub"。 */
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

function footerLink(login: string): HTMLAnchorElement {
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
  link.href = profileUrl(login);

  const url = document.createElement("span");
  url.style.cssText = "overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
  url.textContent = profileUrl(login);
  const arrow = document.createElement("span");
  arrow.style.cssText = "flex:none;opacity:0.7";
  arrow.textContent = "↗";
  link.append(url, arrow);
  return link;
}

/** 名片只用内联样式 + 设计令牌：一次性的浮层，不值得在全局 CSS 里占预算。
 *
 *  版式三行：头像 + 名字/账号、简介、主页地址。宽度钉死 284，四周留足
 *  内边距——浮层外壳没有 padding，内容贴边会显得很挤。长简介按两行截断，
 *  地址单行省略——不然一张名片会把浮层撑到屏幕外。 */
function card(login: string): HTMLElement {
  const box = document.createElement("div");
  box.style.cssText = [
    "display:flex",
    "flex-direction:column",
    "gap:10px",
    "width:284px",
    "padding:12px 14px",
    "box-sizing:border-box",
  ].join(";");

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

  const link = footerLink(login);
  box.append(head, bio, link);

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

function mentionAt(view: EditorView, pos: number): string | null {
  const line = view.state.doc.lineAt(pos);
  for (const mention of scanMentions(line.text, line.from)) {
    if (pos >= mention.from && pos <= mention.to) return mention.login;
  }
  return null;
}

export function mentionHover(): Extension {
  return hoverTooltip(
    (view, pos) => {
      const login = mentionAt(view, pos);
      if (!login) return null;
      const line = view.state.doc.lineAt(pos);
      const found = scanMentions(line.text, line.from).find((item) => item.login === login);
      if (!found) return null;
      return {
        pos: found.from,
        end: found.to,
        above: false,
        create: () => ({ dom: card(login) }),
      };
    },
    { hoverTime: 260 },
  );
}
