import { Show } from "solid-js";
import { renaming, setRenaming } from "../../app/fileOps";
import { localeOf } from "../../app/locale";
import { t } from "../../i18n";
import type { Article } from "../../ipc";
import { RenameInput } from "../RenameInput";
import { clickSuppressed, startArticleDrag } from "../shell/tabDrag";

function stemOf(path: string): string {
  return (
    path
      .split("/")
      .pop()
      ?.replace(/\.mdx?$/i, "") ?? ""
  );
}

/** 行尾信息：非默认语言的版本挂一枚语言标签，日期只在有值时出现。
 *  默认语言不挂标签，中英文成对时一眼能分出哪篇是哪篇。 */
function RowMeta(props: { article: Article }) {
  const lang = () => localeOf(props.article.path)?.label ?? null;
  return (
    <>
      <Show when={lang()}>
        {(label) => (
          <span class="bsearch__tag" title={t("article.locale", { lang: label() })}>
            {label()}
          </span>
        )}
      </Show>
      <Show when={props.article.date}>
        <span class="art-meta">{props.article.date.slice(0, 10)}</span>
      </Show>
    </>
  );
}

export interface ArticleRowProps {
  article: Article;
  changed: boolean;
  active: boolean;
  cursor: boolean;
  onOpen: () => void;
  /** 按目录视图或语言子行按层级缩进；按状态视图顶层不传 */
  indent?: number;
  /** 行内显示的文字；语言子行传文件名路径，普通行省略以显示文章标题 */
  label?: string;
}

/** 不可编辑态的那一行本体：拆出来是为了让 ArticleRow 只负责切换改名输入框。 */
function ArticleButton(props: ArticleRowProps) {
  return (
    <button
      class="art-item"
      classList={{ "is-on": props.active, "is-cursor": props.cursor }}
      style={{ "padding-left": `${8 + (props.indent ?? 0) * 12}px` }}
      onClick={() => {
        // 拖完紧接着的那次 click 要吞掉，否则松手会顺手打开这一篇
        if (!clickSuppressed()) props.onOpen();
      }}
      onPointerDown={(event) =>
        startArticleDrag(
          event,
          props.article.path,
          props.article.title || stemOf(props.article.path),
        )
      }
      onDblClick={(event) => {
        event.preventDefault();
        setRenaming(props.article.path);
      }}
      title={props.article.path}
      data-menu="file"
      data-path={props.article.path}
    >
      <span class="art-title">{props.label ?? (props.article.title || t("article.untitled"))}</span>
      <Show when={props.changed}>
        <span class="art-dot" title={t("article.changed")} />
      </Show>
      <RowMeta article={props.article} />
    </button>
  );
}

/** 一行文章：双击改名，右键出菜单，拖到编辑区边缘开分屏。
 *  改名走和文件树同一套逻辑。 */
export function ArticleRow(props: ArticleRowProps) {
  const editing = () => renaming() === props.article.path;

  return (
    <Show when={editing()} fallback={<ArticleButton {...props} />}>
      <RenameInput
        path={props.article.path}
        initial={stemOf(props.article.path)}
        class="art-rename"
      />
    </Show>
  );
}
