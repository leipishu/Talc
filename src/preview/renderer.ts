/** 渲染器按需加载：markdown-it + highlight.js 加起来四百多 KB，
 *  只在真的要把 Markdown 变成 HTML 时才值得下载，不该拖慢启动。
 *  预览面板和拖动落点预览共用同一份模块实例。 */
type Renderer = typeof import("./markdown");

let renderer: Renderer | null = null;
let loading: Promise<Renderer> | null = null;

export function loadRenderer(): Promise<Renderer> {
  if (renderer) return Promise.resolve(renderer);
  loading ??= import("./markdown").then((module) => {
    renderer = module;
    return module;
  });
  return loading;
}
