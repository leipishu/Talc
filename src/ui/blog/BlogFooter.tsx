import { useMode } from "../../app/modes/context";
import { gitStatusOf } from "../../app/gitState";
import { t } from "../../i18n";
import { IconBranch, IconRefresh } from "../icons";
import { syncRepo } from "../git/actions/remote";
import { busy } from "../git/state";

/** 侧栏脚：分支 · 变更数 · 主操作（有改动时是提交，提交后是同步）。
 *  状态来自共享的仓库状态信号，和文章库、变更面板共用一次请求。 */
export function BlogFooter() {
  const ctx = useMode();
  const status = () => gitStatusOf();

  const changed = () => status()?.changes.length ?? 0;
  const ahead = () => status()?.ahead ?? 0;
  const behind = () => status()?.behind ?? 0;
  const pending = () => ahead() > 0 || behind() > 0;
  const toChanges = () => ctx.patch({ tool: "changes", panelOpen: true });
  const syncing = () => changed() === 0 && pending();

  return (
    <>
      <span class="sb-item sb-item--branch" title={status()?.branch ?? ""}>
        <IconBranch size={11} />
        <span class="sb-item__text">{status()?.branch ?? "—"}</span>
      </span>
      <button
        class="sb-item sb-item--link"
        title={t("status.changed", { count: changed() })}
        onClick={toChanges}
      >
        <span class="sb-count">{changed()}</span>
      </button>
      <button
        class="sb-act"
        style={
          syncing()
            ? {
                display: "inline-flex",
                "align-items": "center",
                gap: "4px",
                color: "var(--accent)",
                background: "var(--accent-soft)",
              }
            : undefined
        }
        disabled={busy() || (changed() === 0 && !pending())}
        title={changed() > 0 ? t("status.commitShort") : t("git.syncHint")}
        onClick={() => {
          if (changed() > 0) toChanges();
          else syncRepo(ctx.session.root);
        }}
      >
        {changed() > 0 ? (
          t("status.commitShort")
        ) : (
          <>
            <IconRefresh size={11} />
            {t("git.sync")}
            {ahead() > 0 ? ` ↑${ahead()}` : ""}
            {behind() > 0 ? ` ↓${behind()}` : ""}
          </>
        )}
      </button>
    </>
  );
}
