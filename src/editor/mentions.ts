import { Decoration, EditorView, WidgetType, hoverTooltip } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { openExternal } from "../ipc";
import { markOf } from "./deco";
import type { Sink } from "./marks";
import { fetchProfile, scanGithubLinks } from "../ext/github";
type GithubLink = ReturnType<typeof scanGithubLinks>[number];
import { t } from "../i18n";

/** GitHub 语法：直观模式把标记换成 `@xxx` / `#123` 的可点链接，
 *  混合模式只给标记上色——原文还得看得见。预览与编辑器共用同一份扫描。 */

export function pushGithubLinks(sink: Sink, hideMarks: boolean): { from: number; to: number }[] {
  const { state, out, clip } = sink;
  const first = state.doc.lineAt(clip.from).number;
  const last = state.doc.lineAt(Math.min(clip.to, state.doc.length)).number;
  const found: { from: number; to: number }[] = [];

  for (let number = first; number <= last; number++) {
    const line = state.doc.line(number);
    if (!line.text.includes("[")) continue;
    for (const link of scanGithubLinks(line.text, line.from)) {
      if (hideMarks) {
        out.push(
          Decoration.replace({ widget: new GithubWidget(link), atomic: true }).range(
            link.from,
            link.to,
          ),
        );
      } else {
        out.push(markOf("cm-inline-code").range(link.from, link.to));
      }
      found.push({ from: link.from, to: link.to });
    }
  }
  return found;
}

/** 直观模式把整段标记换成可点的 `@xxx` / `#123`。
 *  整段是原子的：光标不会落在被隐藏的标记中间。 */
class GithubWidget extends WidgetType {
  constructor(private readonly link: GithubLink) {
    super();
  }

  override eq(other: GithubWidget): boolean {
    return other.link.href === this.link.href && other.link.label === this.link.label;
  }

  override toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-link";
    span.dataset.ghHref = this.link.href;
    span.textContent = this.link.label;
    return span;
  }

  override ignoreEvent(): boolean {
    return true;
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

function issueCard(link: GithubLink): HTMLElement {
  const box = document.createElement("div");
  box.style.cssText =
    "display:flex;flex-direction:column;gap:8px;width:284px;padding:12px 14px;box-sizing:border-box";
  const title = document.createElement("strong");
  title.style.cssText = "font-size:14px;font-weight:650;color:var(--text-1)";
  title.textContent = `${link.kind === "pr" ? "PR" : "Issue"} ${link.label}`;
  const meta = document.createElement("span");
  meta.style.cssText = "font-size:12px;color:var(--text-2);line-height:1.5;word-break:break-all";
  meta.textContent = link.project ?? "";
  box.append(title, meta, footerLink(link.href));
  return box;
}

function cardFor(link: GithubLink): HTMLElement {
  return link.kind === "user" ? userCard(link.value) : issueCard(link);
}

function linkAt(view: EditorView, pos: number): GithubLink | null {
  const line = view.state.doc.lineAt(pos);
  if (!line.text.includes("[")) return null;
  return (
    scanGithubLinks(line.text, line.from).find((item) => pos >= item.from && pos <= item.to) ?? null
  );
}

/** 悬停名片：三种语法共用，离线时只显示名字与链接，不报错。 */
export function githubHover(): Extension {
  return hoverTooltip(
    (view, pos) => {
      const found = linkAt(view, pos);
      if (!found) return null;
      return {
        pos: found.from,
        end: found.to,
        above: false,
        create: () => ({ dom: cardFor(found) }),
      };
    },
    { hoverTime: 260 },
  );
}

/** 点直观模式的链接：跳到 GitHub；标记本身不参与编辑，所以整段做成原子。 */
export function githubLinkClick(): Extension {
  return EditorView.domEventHandlers({
    click(event) {
      if (event.button !== 0) return false;
      const element = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-gh-href]");
      const href = element?.dataset.ghHref;
      if (!href) return false;
      event.preventDefault();
      void openExternal(href).catch(() => undefined);
      return true;
    },
  });
}
