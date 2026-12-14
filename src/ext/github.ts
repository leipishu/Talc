/** GitHub 社交语法：`@octocat` 指向用户主页。
 *
 *  `#123` / `GH-123` 需要知道当前仓库，而仓库 slug 还没进 IPC 契约
 *  （`talc-git` 只暴露分支与提交），所以暂时只认提及。
 *
 *  悬停卡片用 GitHub 的公开 API（CSP 里已经放行 `api.github.com`）：
 *  未登录每小时 60 次，够看几个人；失败时只显示名字与链接，不报错。 */

export interface Mention {
  from: number;
  to: number;
  login: string;
}

/** GitHub 用户名的规则：字母数字与连字符，不能以连字符开头/结尾，最长 39。 */
const MENTION = /(^|[\s([{，。、；：！？"'（【])@([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?)/g;

/** 扫出 `@login`。`offset` 是这段文字在文档里的起点。 */
export function scanMentions(text: string, offset: number): Mention[] {
  if (!text.includes("@")) return [];
  const out: Mention[] = [];
  MENTION.lastIndex = 0;
  let match = MENTION.exec(text);
  while (match) {
    const at = match.index + match[1].length;
    out.push({
      from: offset + at,
      to: offset + at + match[2].length + 1,
      login: match[2],
    });
    match = MENTION.exec(text);
  }
  return out;
}

export function profileUrl(login: string): string {
  return `https://github.com/${login}`;
}

export interface Profile {
  login: string;
  name: string | null;
  bio: string | null;
  avatar: string | null;
}

const CACHE = new Map<string, Profile | null>();

/** 取用户资料。失败返回 null，调用方降级成"名字 + 链接"。 */
export async function fetchProfile(login: string): Promise<Profile | null> {
  const key = login.toLowerCase();
  if (CACHE.has(key)) return CACHE.get(key) ?? null;

  let profile: Profile | null = null;
  try {
    const response = await fetch(`https://api.github.com/users/${encodeURIComponent(login)}`, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (response.ok) {
      const data = (await response.json()) as {
        login?: string;
        name?: string | null;
        bio?: string | null;
        avatar_url?: string | null;
      };
      profile = {
        login: data.login ?? login,
        name: data.name ?? null,
        bio: data.bio ?? null,
        avatar: data.avatar_url ?? null,
      };
    }
  } catch {
    profile = null;
  }
  // 失败也缓存：一个不存在的用户名不该每次悬停都再打一次 API
  CACHE.set(key, profile);
  return profile;
}
