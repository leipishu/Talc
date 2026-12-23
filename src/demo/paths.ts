export const BLOG_ROOT = "demo://blog";
export const SIMPLE_ROOT = "demo://simple";
export const DEMO_NOTES_ROOT = "demo://vault";
export const EXPORT_ROOT = "demo://exports";

/** 统一分隔符，并收拢 `demo://`、`demo:/` 两种写法与 `.` / `..` 段。
 *  前端 `editor/assets.ts` 的 normalize 会把双斜杠压成单斜杠，这里双向兼容。 */
export function canonPath(input: string): string {
  const replaced = input.replace(/\\/g, "/").trim();
  const schemeMatch = /^(demo|file|asset):\/+(.*)$/i.exec(replaced);
  if (schemeMatch) {
    const scheme = (schemeMatch[1] ?? "demo").toLowerCase();
    return `${scheme}://${cleanSegments(schemeMatch[2] ?? "")}`;
  }
  return cleanSegments(replaced);
}

function cleanSegments(rest: string): string {
  const out: string[] = [];
  for (const part of rest.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      out.pop();
    } else {
      out.push(part);
    }
  }
  return out.join("/");
}

export function joinPath(root: string, rel: string): string {
  const clean = rel.replace(/\\/g, "/").replace(/^\/+/, "");
  return canonPath(`${root.replace(/\/+$/, "")}/${clean}`);
}

export function dirName(path: string): string {
  const clean = canonPath(path);
  const at = clean.lastIndexOf("/");
  return at < 0 ? "" : clean.slice(0, at);
}

export function baseName(path: string): string {
  const clean = path.replace(/\\/g, "/");
  const at = clean.lastIndexOf("/");
  return at < 0 ? clean : clean.slice(at + 1);
}

export function stemOf(path: string): string {
  return baseName(path).replace(/\.(md|markdown|mdx)$/i, "");
}

export function relFromRoot(root: string, path: string): string {
  const cleanRoot = canonPath(root).replace(/\/+$/, "");
  const cleanPath = canonPath(path);
  if (cleanPath === cleanRoot) return "";
  if (cleanPath.startsWith(`${cleanRoot}/`)) return cleanPath.slice(cleanRoot.length + 1);
  return cleanPath.replace(/^demo:\/\//, "");
}

export function absInRoot(root: string, path: string): string {
  const cleanRoot = canonPath(root);
  const cleanPath = canonPath(path);
  if (cleanPath.startsWith(`${cleanRoot}/`)) return cleanPath;
  if (/^demo:\/\//i.test(cleanPath)) {
    // 可能是 `demo://blog` 下误带根或跨根路径：取根目录之后的一段
    const tail = cleanPath.replace(/^demo:\/\//i, "").replace(/^[^/]+\//, "");
    return joinPath(cleanRoot, tail || baseName(cleanPath));
  }
  return joinPath(cleanRoot, cleanPath.replace(/^\/+/, ""));
}
