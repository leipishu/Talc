// 构建 Windows 的 HTML 安装器：Talc_<version>_x64-setup.exe。
//
// 流程：
//   1. pnpm build + cargo build -p talc --features tauri/custom-protocol
//      （必须带 custom-protocol，否则产物会去连 localhost:5183 开发服务器）
//   2. cargo build installer/uninstall   —— 产出卸载程序 talc-uninstall.exe
//   3. 用 Brotli 压缩主程序、文件图标与卸载程序，连同 manifest.json 放进
//      installer/setup/payload（编译时嵌入，运行时解压）
//   4. cargo build installer/setup       —— 产出 HTML 安装器 talc-setup.exe
//   5. 复制到 target/release/bundle/installer/Talc_<version>_x64-setup.exe
//
// 用法：由 tools/tauri.mjs 在 `pnpm tauri build` 之后调用；
//       也可单独 `pnpm installer` 只构建 HTML 安装器。
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants } from "node:zlib";

const root = fileURLToPath(new URL("..", import.meta.url));
const isWin = process.platform === "win32";

function run(command, args, cwd = root) {
  console.log(`\n$ ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, { cwd, stdio: "inherit", shell: isWin });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const config = JSON.parse(readFileSync(join(root, "src-tauri", "tauri.conf.json"), "utf8"));
const version = config.version;
const payload = join(root, "installer", "setup", "payload");
const uninstallDir = join(root, "installer", "uninstall");
const setupDir = join(root, "installer", "setup");

rmSync(payload, { recursive: true, force: true });
mkdirSync(payload, { recursive: true });

run("pnpm", ["build"]);
run("cargo", ["build", "--release", "-p", "talc", "--features", "tauri/custom-protocol"]);
run("cargo", ["build", "--release", "--manifest-path", join(uninstallDir, "Cargo.toml")]);

const exe = isWin ? ".exe" : "";
const appExe = join(root, "target", "release", `talc${exe}`);
if (!existsSync(appExe)) {
  console.error(`找不到主程序：${appExe}`);
  process.exit(1);
}

/** 压缩单个文件到 payload/<name>.br，返回解压后的体积。 */
function pack(from, name) {
  const data = readFileSync(from);
  const packed = brotliCompressSync(data, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
  });
  writeFileSync(join(payload, `${name}.br`), packed);
  console.log(
    `  ${name}: ${(data.length / 1048576).toFixed(2)} MB → ${(packed.length / 1048576).toFixed(2)} MB`,
  );
  return { name, size: data.length };
}

const files = [
  pack(appExe, `talc${exe}`),
  pack(join(root, "src-tauri", "icons", "md-file-light.ico"), "md-file-light.ico"),
  pack(join(root, "src-tauri", "icons", "md-file-dark.ico"), "md-file-dark.ico"),
  pack(join(uninstallDir, "target", "release", `talc-uninstall${exe}`), `talc-uninstall${exe}`),
];
writeFileSync(join(payload, "manifest.json"), JSON.stringify({ version, files }));

run("cargo", ["build", "--release", "--manifest-path", join(setupDir, "Cargo.toml")]);

const setupExe = join(setupDir, "target", "release", `talc-setup${exe}`);
const outDir = join(root, "target", "release", "bundle", "installer");
const outFile = join(outDir, `Talc_${version}_x64-setup${exe}`);
mkdirSync(outDir, { recursive: true });
copyFileSync(setupExe, outFile);
console.log(
  `\n安装器已生成：${outFile}（${(readFileSync(outFile).length / 1048576).toFixed(2)} MB）`,
);
