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
  names.style.cssText = "display:flex;flex-direction:column;min-width:0;line-height:1.3";
  const name = document.createElement("strong");
  name.style.cssText = "font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
  name.textContent = `@${login}`;
  const handle = document.createElement("span");
  handle.style.cssText = "font-size:11px;color:var(--text-3)";
  handle.textContent = "GitHub";
  names.append(name, handle);
  return { names, name, handle };
}

/** 名片只用内联样式 + 设计令牌：一次性的浮层，不值得在全局 CSS 里占预算。
 *
 *  版式三行：头像 + 名字/账号、简介、主页地址。宽度钉死 260，
 *  长简介按两行截断，地址单行省略——不然一张名片会把浮层撑到屏幕外。 */
function card(login: string): HTMLElement {
  const box = document.createElement("div");
  box.style.cssText = [
    "display:flex",
    "flex-direction:column",
    "gap:8px",
    "width:260px",
    "padding:2px 0",
  ].join(";");

  const head = document.createElement("div");
  head.style.cssText = "display:flex;align-items:center;gap:10px;min-width:0";

  const avatar = document.createElement("img");
  avatar.style.cssText =
    "width:32px;height:32px;border-radius:50%;flex:none;object-fit:cover;background:var(--bg-inset)";
  avatar.alt = "";
  avatar.hidden = true;

  const { names, name, handle } = nameBlock(login);
  head.append(avatar, names);

  const bio = document.createElement("p");
  bio.style.cssText = [
    "margin:0",
    "font-size:12px",
    "line-height:1.5",
    "color:var(--text-2)",
    "display:-webkit-box",
    "-webkit-line-clamp:2",
    "-webkit-box-orient:vertical",
    "overflow:hidden",
  ].join(";");
  bio.textContent = t("editor.mention.loading");

  const link = document.createElement("a");
  link.style.cssText = [
    "font-size:11px",
    "color:var(--accent)",
    "text-decoration:none",
    "overflow:hidden",
    "text-overflow:ellipsis",
    "white-space:nowrap",
  ].join(";");
  link.href = profileUrl(login);
  link.textContent = profileUrl(login);

  box.append(head, bio, link);

  void fetchProfile(login).then((profile) => {
    if (!profile) {
      bio.textContent = t("editor.mention.offline");
      return;
    }
    if (profile.avatar) {
      avatar.src = profile.avatar;
      avatar.hidden = false;
    }
    if (profile.name) {
      name.textContent = profile.name;
      handle.textContent = `@${profile.login}`;
    }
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
