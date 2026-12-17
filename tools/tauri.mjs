// Tauri CLI 包装器：让 `pnpm tauri build` 一次产出三种 Windows 安装包。
//
//   pnpm tauri build     → tauri build（msi + nsis）
//                        → tools/build-installer.mjs（HTML 向导）
//                        → tools/win-postbuild.mjs（完整性级别修正）
//   pnpm tauri <其它命令> → 原样透传给真正的 Tauri CLI（dev / icon / ...）。
//
// 非 Windows 平台只跑 tauri build：自定义安装器与后处理都只针对 Windows。
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const cli = join(root, "node_modules", "@tauri-apps", "cli", "tauri.js");
const args = process.argv.slice(2);

function run(command, cmdArgs) {
  console.log(`\n$ ${command} ${cmdArgs.join(" ")}`);
  const result = spawnSync(command, cmdArgs, { cwd: root, stdio: "inherit" });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run(process.execPath, [cli, ...args]);

if (args[0] === "build" && process.platform === "win32") {
  run(process.execPath, [join(root, "tools", "build-installer.mjs")]);
  run(process.execPath, [join(root, "tools", "win-postbuild.mjs")]);
}
