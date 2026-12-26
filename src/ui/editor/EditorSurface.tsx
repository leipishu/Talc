import { Match, Show, Switch } from "solid-js";
import { useMode } from "../../app/modes/context";
import { focusPane, paneText, paneView, tabVirtual } from "../../app/modes/store";
import { reloadFromDisk } from "../../app/document";
import { keepLocalConflict } from "../../app/conflict";
import { splitFrontMatter } from "../../doc/frontmatter";
import type { LeafId } from "../../app/modes/types";
import { t } from "../../i18n";
import { Async } from "../../app/async";
import { chunk } from "../../app/chunks";
import { PropsBar } from "../props/PropsBar";
import { Toolbar } from "./Toolbar";
import { Button } from "../kit/core/Button";

/** 编辑器单独成块：CodeMirror 加上 markdown 语言包是启动包里最重的一块，
 *  它不该挡住「纸、标签条、属性条」的第一次绘制。
 *
 *  占位与编辑器同宽同高，chunk 到位时文字不会跳一下。用 `Async` 而不是
 *  `lazy` + `Suspense`：后者会被子树里任何一次资源取数触发，整块编辑面
 *  （连同外面的外壳）都会被拆掉重画。 */
const Editor = Async("chunk:editor", chunk.editor, () => <div class="editor-host" />);

/** 站点控制台单独成块：它把配置 / 数据 / 检查三份界面一起拉进来，
 *  不该跟着启动包走。占位与编辑面同高，切换时不跳。 */
const Console = Async<{ root: string }>("chunk:console", chunk.siteConsole, () => (
  <div class="editor-host" />
));

/** 预览也是虚拟标签：一个 iframe，指向开发服务器。 */
const Preview = Async<{ root: string }>("chunk:preview", chunk.devPreview, () => (
  <div class="editor-host" />
));

/** 封面工作台也是虚拟标签：封面库与文章封面并排看，按需加载。 */
const Covers = Async<{ root: string }>("chunk:covers", chunk.coversWorkbench, () => (
  <div class="editor-host" />
));

/** 提交图也是虚拟标签：列表 + 详情，占满整栏。 */
const GitGraph = Async<Record<string, never>>("chunk:git-graph", chunk.gitGraph, () => (
  <div class="editor-host" />
));

/** 提交文件差异也是虚拟标签：整栏展示双栏 / 统一差异。 */
const GitDiff = Async<Record<string, never>>("chunk:git-diff", chunk.gitDiff, () => (
  <div class="editor-host" />
));

/** 一栏的完整编辑面：属性条 → 格式栏（所见即所得）→ 冲突提示 → 编辑器。
 *  两栏各挂一份，各自编辑自己那一篇。 */
export function EditorSurface(props: { leafId?: LeafId }) {
  const ctx = useMode();
  const pane = () => props.leafId ?? focusPane(ctx.id);

  // 虚拟标签没有磁盘正文：属性条、格式栏、冲突提示都不适用
  const kind = () => tabVirtual(ctx.id, pane())?.kind ?? null;
  const root = () => ctx.session.root ?? "";

  /* 按种类各占一个 Match，不要写成一个 `Show` + 三元。
   * `Show` 的 children 只在"真值翻转"时重跑：控制台与预览都是虚拟标签，
   * 两者同在一栏时真值一直是 true，三元里选中的那一支会被冻住——从控制台
   * 切到预览，画出来的还是控制台（反过来也一样）。Match 的 `when` 是布尔，
   * 两种内容各自独立地挂载与卸载。 */
  return (
    <Switch fallback={<EditorPane leafId={pane()} />}>
      <Match when={kind() === "console"}>
        <Console root={root()} />
      </Match>
      <Match when={kind() === "preview"}>
        <Preview root={root()} />
      </Match>
      <Match when={kind() === "covers"}>
        <Covers root={root()} />
      </Match>
      <Match when={kind() === "graph"}>
        <GitGraph />
      </Match>
      <Match when={kind() === "diff"}>
        <GitDiff />
      </Match>
    </Switch>
  );
}

/** 普通文档的编辑面。拆出来是为了让虚拟标签的分支只有一行。 */
function EditorPane(props: { leafId: LeafId }) {
  const ctx = useMode();
  const pane = () => props.leafId;

  const reload = () => {
    const path = ctx.session.docPath;
    if (path) void reloadFromDisk(path);
  };

  const keepLocal = () => {
    const path = ctx.session.docPath;
    if (path) void keepLocalConflict(path);
  };

  /** 属性条只在有 front-matter 时出现：简单模式的文件大多没有元数据，
   *  空着的一条「无 frontmatter」只是噪声。有了 front-matter 之后它照旧是
   *  那份可视化编辑区，与博客、笔记共用同一套表单。 */
  const showProps = () => ctx.id !== "simple" || splitFrontMatter(paneText(ctx.id, pane())).present;

  return (
    <>
      <Show when={showProps()}>
        <PropsBar leafId={pane()} />
      </Show>
      <Show when={paneView(ctx.id, pane()) === "wysiwyg"}>
        <Toolbar leafId={pane()} />
      </Show>
      <Show when={focusPane(ctx.id) === pane() && ctx.session.external}>
        <div class="conflict">
          <span class="conflict__text">{t("editor.external")}</span>
          <Button size="sm" onClick={reload}>
            {t("editor.externalReload")}
          </Button>
          <Button size="sm" appearance="ghost" onClick={keepLocal}>
            {t("editor.externalKeep")}
          </Button>
        </div>
      </Show>
      <Editor leafId={pane()} />
    </>
  );
}
