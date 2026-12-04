/** 标签显示名：路径最后一段，去掉 `.md`。 */
export function tabName(path: string | null): string {
  if (!path) return "";
  const parts = path.split(/[\\/]/).filter(Boolean);
  const name = parts[parts.length - 1] ?? path;
  return name.replace(/\.mdx?$/i, "");
}
