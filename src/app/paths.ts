/** 路径最后一段：仓库名、文件名都用它。 */
export function baseName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

/** 上一级目录：`D:/a/b.md` → `D:/a`。盘符根与 `/a.md` 保留分隔符，
 *  没有分隔符的裸文件名返回空串（拿它当根只会解析错）。 */
export function parentOf(path: string): string {
  const cut = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  if (cut < 0) return "";
  if (cut === 0) return path.slice(0, 1);
  const parent = path.slice(0, cut);
  return /^[a-zA-Z]:$/.test(parent) ? `${parent}/` : parent;
}

/** 仓库根与绝对路径之间的换算。git 给的一律是仓库相对路径（`/` 分隔），
 *  界面上的路径是绝对路径，两边都得能对上。 */
export function relativeTo(root: string, path: string): string {
  const target = path.replace(/\\/g, "/");
  const base = root.replace(/\\/g, "/").replace(/\/+$/, "");
  if (target === base) return "";
  return target.startsWith(`${base}/`) ? target.slice(base.length + 1) : target;
}

export function absoluteOf(root: string, path: string): string {
  const separator = root.includes("\\") ? "\\" : "/";
  const base = root.replace(/[\\/]+$/, "");
  return `${base}${separator}${path.split("/").join(separator)}`;
}

/** Windows 风格路径（盘符绝对路径或 UNC）：NTFS 大小写不敏感。 */
function isWindowsPath(path: string): boolean {
  return /^[a-zA-Z]:\//.test(path) || path.startsWith("//");
}

/** 合并重复的分隔符；UNC 开头的 `//` 保留。 */
function collapseSlashes(path: string): string {
  const unc = path.startsWith("//");
  const collapsed = path.replace(/\/+/g, "/");
  return unc ? `/${collapsed}` : collapsed;
}

/** 路径比较键：统一分隔符、合并重复斜杠；Windows 路径转小写（`D://Blog//A.md` 与
 *  `d:/blog/a.md` 在磁盘上是同一个文件，不归一就会开成两个标签互相覆盖）。 */
export function pathKey(path: string): string {
  const normalized = collapseSlashes(path.replace(/\\/g, "/"));
  return isWindowsPath(normalized) ? normalized.toLowerCase() : normalized;
}

/** 两个路径是否指向同一个文件（忽略分隔符风格、重复斜杠与 Windows 大小写差异）。 */
export function samePath(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return pathKey(a) === pathKey(b);
}
