import { For, Show, createResource, createSignal } from "solid-js";
import { t } from "../../i18n";
import type { MessageKey } from "../../i18n";
import { Async } from "../../app/async";
import { chunk } from "../../app/chunks";
import { fsRev } from "../../app/store";
import { siteConfigFiles, type ConfigFileInfo, type ConfigRole } from "../../ipc";
import { FILE_META, FILE_PATH, FILES_LIST, FILES_MAIN, FILES_ROW, fileRow } from "./cardStyles";

/** 角色标签：同一个 `_config.yml` 在站点根是主配置、在主题里是主题配置。 */
const ROLE: Record<ConfigRole, MessageKey> = {
  site: "site.roleSite",
  theme: "site.roleTheme",
  data: "site.roleData",
  i18n: "site.roleI18n",
  sidebar: "site.roleSidebar",
  schema: "site.roleSchema",
};

const Code = Async<{ root: string; file: string; onDirty?: (dirty: boolean) => void }>(
  "chunk:siteCode",
  chunk.siteCode,
  () => <p class="art-hint">{t("site.codeLoading")}</p>,
);

function sizeOf(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

function FileRow(props: { item: ConfigFileInfo; active: boolean; onPick: (path: string) => void }) {
  return (
    <button
      style={fileRow(props.active)}
      title={props.item.path}
      onClick={() => props.onPick(props.item.path)}
    >
      <span style={FILE_PATH}>{props.item.path}</span>
      <span style={FILE_META}>
        {t(ROLE[props.item.role])} · {sizeOf(props.item.bytes)}
      </span>
    </button>
  );
}

/** 配置文件页：左边清单、右边代码编辑器。
 *
 *  清单来自画像（`site_config_files`），它同时是写回的白名单——前端拿不到
 *  "随便写仓库里任何文件"的能力。表单改不了的（TS/JS、数据表、翻译表）
 *  在这里都能改，这就是"所有配置文件都可改"的落点。 */
export function ConfigFiles(props: {
  root: string;
  file: string | null;
  onPick: (file: string) => void;
  onDirty?: (dirty: boolean) => void;
}) {
  const [files] = createResource(
    () => [props.root, fsRev()] as const,
    ([root]) => siteConfigFiles(root),
  );
  const [dirty, setDirty] = createSignal(false);
  const list = () => files() ?? [];
  const current = () => props.file ?? list()[0]?.path ?? null;

  // 脏标记两处都要：本页用来拦"换文件"，控制台用来拦"切页签"
  const mark = (next: boolean) => {
    setDirty(next);
    props.onDirty?.(next);
  };

  // 换文件前拦一道：没保存的改动换过去就没了，而撤销栈是跟着文件走的
  const pick = (path: string) => {
    if (path === current()) return;
    if (dirty() && !window.confirm(t("site.codeUnsavedSwitch"))) return;
    props.onPick(path);
  };

  return (
    <Show when={list().length > 0} fallback={<p class="empty-state">{t("site.filesEmpty")}</p>}>
      <div style={FILES_ROW}>
        <div style={FILES_LIST}>
          <For each={list()}>
            {(item) => <FileRow item={item} active={current() === item.path} onPick={pick} />}
          </For>
        </div>
        <div style={FILES_MAIN}>
          <Show when={current()} fallback={<p class="empty-state">{t("site.filesEmpty")}</p>}>
            {(path) => <Code root={props.root} file={path()} onDirty={mark} />}
          </Show>
        </div>
      </div>
    </Show>
  );
}
