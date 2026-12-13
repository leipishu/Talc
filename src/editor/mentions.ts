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

/** 名片只用内联样式 + 设计令牌：一次性的浮层，不值得在全局 CSS 里占预算。 */
function card(login: string): HTMLElement {
  const box = document.createElement("div");
  box.style.cssText = "max-width:260px;display:flex;flex-direction:column;gap:6px";

  const head = document.createElement("div");
  head.style.cssText = "display:flex;align-items:center;gap:8px";
  const avatar = document.createElement("img");
  avatar.style.cssText = "width:28px;height:28px;border-radius:50%";
  avatar.alt = "";
  avatar.hidden = true;
  const name = document.createElement("strong");
  name.textContent = `@${login}`;
  head.append(avatar, name);

  const bio = document.createElement("p");
  bio.style.cssText = "margin:0;color:var(--text-2)";
  bio.textContent = t("editor.mention.loading");

  const link = document.createElement("a");
  link.style.cssText = "color:var(--accent)";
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
    name.textContent = profile.name ? `${profile.name} · @${profile.login}` : `@${profile.login}`;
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
