// Windows 打包后处理：修正安装包的完整性级别。
//
// 为什么需要它：如果工作区目录带有 Low 完整性标签（例如某些沙箱/审计环境），
// 构建产物会继承 Low 完整性。直接双击这种 NSIS 安装包时，安装器以 Low 完整性运行，
// 无法往 C: 盘的 %TEMP%（Medium 完整性）写临时文件，NSIS 会弹出
// "Error writing temporary file. Make sure your temp folder is valid."。
// MSI 不受影响，因为安装由 msiexec 进程（更高完整性）执行。
// 把产物显式标成 Medium 即可在本机直接运行；GitHub Actions 构建的产物没有这个问题。
//
// 用法：node tools/win-postbuild.mjs（`pnpm tauri:build` 会在 tauri build 之后自动调用）。
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform !== "win32") {
  process.exit(0);
}

const root = fileURLToPath(new URL("..", import.meta.url));
const release = join(root, "target", "release");

/** @returns {string[]} */
function builtArtifacts() {
  const files = [];
  const exe = join(release, "talc.exe");
  if (existsSync(exe)) files.push(exe);
  for (const [dir, ext] of [
    ["installer", ".exe"],
    ["nsis", ".exe"],
    ["msi", ".msi"],
  ]) {
    const folder = join(release, "bundle", dir);
    if (!existsSync(folder)) continue;
    for (const name of readdirSync(folder)) {
      if (name.toLowerCase().endsWith(ext)) files.push(join(folder, name));
    }
  }
  return files;
}

function run(command, args) {
  return spawnSync(command, args, { encoding: "utf8", windowsHide: true });
}

let changed = 0;
for (const file of builtArtifacts()) {
  const acl = run("icacls", [file]);
  const label = `${acl.stdout ?? ""}\n${acl.stderr ?? ""}`;
  if (!/Low Mandatory Level/i.test(label)) continue;
  const fixed = run("icacls", [file, "/setintegritylevel", "Medium"]);
  if (fixed.status === 0) {
    changed++;
    console.log(`完整性级别已提升为 Medium：${file}`);
  } else {
    console.warn(
      `无法提升完整性级别：${file}\n` +
        "  当前终端本身可能是 Low 完整性。请在普通终端执行：\n" +
        `  icacls "${file}" /setintegritylevel Medium\n` +
        "  或把安装包复制到下载/桌面等普通目录后再运行。",
    );
  }
}

if (changed === 0) console.log("Windows 产物完整性级别无需调整。");
