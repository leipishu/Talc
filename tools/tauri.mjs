// Tauri CLI 包装器：让 `pnpm tauri build` 一次产出三种 Windows 安装包。
//
//   pnpm tauri build     → tauri build（msi + nsis）
//                        → tools/build-installer.mjs（HTML 向导）
//                        → tools/win-postbuild.mjs（完整性级别修正）
//   pnpm tauri <其它命令> → 原样透传给真正的 Tauri CLI（dev / icon / ...）。
//
// Windows 开发构建会把 target 放进工作区；工作区若被 IDE 标成 Low 完整性，
// 编出来的 talc.exe 也是 Low，系统"另存为"对话框就不让用户写到下载/文档等
// Medium 目录。dev 目标目录改到 %LOCALAPPDATA%，产物继承 Medium，写盘权限
// 与普通安装版一致。用户已显式指定 CARGO_TARGET_DIR 时不覆盖。
//
// 非 Windows 平台只跑 tauri build：自定义安装器与后处理都只针对 Windows。
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const cli = join(root, "node_modules", "@tauri-apps", "cli", "tauri.js");
const args = process.argv.slice(2);
const env = { ...process.env };

function run(command, cmdArgs) {
  console.log(`\n$ ${command} ${cmdArgs.join(" ")}`);
  const result = spawnSync(command, cmdArgs, { cwd: root, stdio: "inherit", env });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

if (args[0] === "dev" && process.platform === "win32" && !env.CARGO_TARGET_DIR) {
  const local = env.LOCALAPPDATA || join(homedir(), "AppData", "Local");
  env.CARGO_TARGET_DIR = join(local, "Talc", "dev-target");
  console.log(`Windows 开发构建目录：${env.CARGO_TARGET_DIR}`);
}

run(process.execPath, [cli, ...args]);

if (args[0] === "build" && process.platform === "win32") {
  run(process.execPath, [join(root, "tools", "build-installer.mjs")]);
  run(process.execPath, [join(root, "tools", "win-postbuild.mjs")]);
}
