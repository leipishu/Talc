import { t } from "../i18n";
import { showToast } from "../app/store";
import { loadInto } from "./io";
import { briefs } from "./index/state";
import { notesConfig } from "./store/config";
import { activeTab } from "./store/tabs";
import { workspace } from "./store/workspace";

/** 随机笔记。
 *
 *  候选来自索引的轻量列表，不重新扫盘：一万篇的库也能立刻给答案。
 *  归档目录里的东西不该被翻出来——"随机回顾"翻到三年前的归档只会
 *  让人把这个功能关掉，所以按配置的目录前缀排除。 */
export function openRandom(): void {
  const root = workspace.vault;
  if (!root) {
    showToast(t("notes.toast.noVault"));
    return;
  }

  const archive = notesConfig()
    .archiveDirs.map((dir) =>
      dir
        .trim()
        .replace(/\\/g, "/")
        .replace(/^\/+|\/+$/g, ""),
    )
    .filter((dir) => dir !== "");

  const current = activeTab()?.path;
  const usable = briefs().filter(
    (item) => !archive.some((dir) => item.path === dir || item.path.startsWith(`${dir}/`)),
  );

  // 库里只剩当前这一篇时，打开它等于什么也没发生；这时退回"含当前"仍然
  // 比一条报错有用——用户按了命令，总得看到一篇。
  const candidates = usable.filter((item) => item.path !== current);
  const pool = candidates.length > 0 ? candidates : usable;
  if (pool.length === 0) {
    showToast(t("notes.toast.randomEmpty"));
    return;
  }

  const pick = pool[Math.floor(Math.random() * pool.length)];
  void loadInto(pick.path);
}
