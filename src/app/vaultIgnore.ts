import { ignoreTalc } from "../ipc/git";

/** 打开工作区时把 `<根>/.talc/` 补进仓库的本地忽略列表（`.git/info/exclude`）。
 *
 *  索引缓存、快照、回收站都写在那个目录下，只反映本机状态，不该进版本库。
 *  写的是 `.git/info/exclude` 而不是 `.gitignore`：后者被版本库跟踪，替用户改它
 *  会凭空多出一条未提交改动。
 *  不在仓库里、已经被忽略、或者根本没有桌面后端都是正常情况；写不进去也只是
 *  git 面板里多几行未跟踪文件，不值得挡住打开流程，所以错误在这里吞掉。 */
export function ignoreTalcDir(root: string): void {
  void ignoreTalc(root).catch(() => undefined);
}
