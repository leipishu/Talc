import { createResource } from "solid-js";
import { useMode } from "../../app/modes/context";
import { gitRev } from "../../app/store";
import { t } from "../../i18n";
import { gitStatus, isDesktop } from "../../ipc";
import { IconBranch } from "../icons";

/** 侧栏脚：分支 · 变更数 · 提交。变更数点一下就跳到"变更"面板。 */
export function BlogFooter() {
  const ctx = useMode();
  const [status] = createResource(
    () => [ctx.session.root, gitRev()] as const,
    async ([root]) => {
      if (!isDesktop || !root) return null;
      try {
        return await gitStatus(root);
      } catch {
        return null;
      }
    },
  );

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
