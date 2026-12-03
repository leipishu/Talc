import { useMode } from "../../app/modes/context";
import { gitStatusOf } from "../../app/gitState";
import { t } from "../../i18n";
import { IconBranch } from "../icons";

/** 侧栏脚：分支 · 变更数 · 提交。变更数点一下就跳到"变更"面板。
 *  状态来自共享的仓库状态信号，和文章库、变更面板共用一次请求。 */
export function BlogFooter() {
  const ctx = useMode();
  const status = () => gitStatusOf();

  const changed = () => status()?.changes.length ?? 0;
  const toChanges = () => ctx.patch({ tool: "changes", panelOpen: true });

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
      <button class="sb-act" disabled={changed() === 0} onClick={toChanges}>
        {t("status.commitShort")}
      </button>
    </>
  );
}
