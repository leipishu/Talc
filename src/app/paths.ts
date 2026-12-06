/** 路径最后一段：仓库名、文件名都用它。 */
export function baseName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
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
