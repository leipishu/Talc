// 版本单一事实源（根目录 version.json）的计算与文本替换纯函数。
// 与 src/app/version.ts 规则保持一致，供 Node 脚本与 CI 直接调用（无第三方依赖）。

/**
 * @param {string | boolean | null | undefined} value
 * @returns {"alpha" | "beta" | null}
 */
export function resolveChannel(value) {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "a" || normalized === "alpha") return "alpha";
  if (normalized === "b" || normalized === "beta") return "beta";
  return null;
}

/**
 * @param {{ version: string, isBetaAlpha?: string | boolean | null, BetaAlphaVersion?: string | number | null }} config
 */
export function computeVersionInfo(config) {
  if (!config || typeof config.version !== "string" || !config.version.trim()) {
    throw new Error("version.json 必须提供非空的 version 字段");
  }
  const base = config.version.trim().replace(/^v/i, "");
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(base)) {
    throw new Error(`version 字段不是合法的基础语义化版本号：${config.version}`);
  }
  const channel = resolveChannel(config.isBetaAlpha);
  const rawNumber = config.BetaAlphaVersion;
  const hasNumber =
    rawNumber !== undefined && rawNumber !== null && String(rawNumber).trim() !== "";
  const suffixNumber = channel !== null && hasNumber ? String(rawNumber).trim() : null;
  if (suffixNumber !== null && !/^[0-9A-Za-z.-]+$/.test(suffixNumber)) {
    throw new Error(`BetaAlphaVersion 含非法字符：${suffixNumber}`);
  }
  const version =
    channel === null
      ? base
      : suffixNumber !== null
        ? `${base}-${channel}-${suffixNumber}`
        : `${base}-${channel}`;
  const labelName = channel === "alpha" ? "Alpha" : channel === "beta" ? "Beta" : null;
  return {
    base,
    channel,
    suffixNumber,
    version,
    tag: `v${version}`,
    isPrerelease: channel !== null,
    prereleaseArg: channel !== null ? "true" : "false",
    channelLabel:
      labelName === null ? null : suffixNumber ? `${labelName} ${suffixNumber}` : labelName,
  };
}

function replaceFirst(text, pattern, replacement, label) {
  if (!pattern.test(text)) {
    throw new Error(`未能在目标文件中匹配到待替换字段：${label}`);
  }
  return text.replace(pattern, replacement);
}

export function updateJsonVersion(text, version) {
  return replaceFirst(text, /"version"\s*:\s*"[^"]*"/, `"version": "${version}"`, "json version");
}

export function updateWorkspaceCargoVersion(text, version) {
  return replaceFirst(
    text,
    /(\[workspace\.package\][\s\S]*?\nversion\s*=\s*")[^"]+(")/,
    `$1${version}$2`,
    "Cargo.toml [workspace.package] version",
  );
}

export function updatePackageCargoVersion(text, version) {
  return replaceFirst(
    text,
    /(\[package\][\s\S]*?\nversion\s*=\s*")[^"]+(")/,
    `$1${version}$2`,
    "Cargo.toml [package] version",
  );
}

export function updateSetupMainRsFallback(text, version) {
  return replaceFirst(
    text,
    /(fn app_version\(\)\s*->\s*String\s*\{[\s\S]*?unwrap_or_else\(\|\|\s*")[^"]+("\.into\(\)\))/,
    `$1${version}$2`,
    "installer/setup/src/main.rs app_version fallback",
  );
}

export function updateSetupHtmlPlaceholder(text, version) {
  return replaceFirst(
    text,
    /(<span id="ver">)v?[^<]*(<\/span>)/,
    `$1v${version}$2`,
    "installer/setup/ui/index.html #ver placeholder",
  );
}

/** 更新 Cargo.lock 中所有本地（无 source 字段）[[package]] 块的版本号。 */
export function updateCargoLockText(text, version) {
  const normalized = text.replace(/\r\n/g, "\n");
  const parts = normalized.split("\n[[package]]\n");
  const head = parts.shift() ?? "";
  const blocks = parts.map((block) => {
    if (/^source\s*=/m.test(block)) return block;
    return block.replace(/^version = "[^"]+"/m, `version = "${version}"`);
  });
  return head + blocks.map((block) => `\n[[package]]\n${block}`).join("");
}

/** Cargo.lock 中所有无 source 字段的本地 [[package]] 块版本号是否与目标一致。 */
export function cargoLockMatches(lockText, version) {
  return updateCargoLockText(lockText, version) === lockText.replace(/\r\n/g, "\n");
}

/** 同步目标清单：文件相对路径 → 纯文本转换函数。 */
export const SYNC_TARGETS = [
  { path: "package.json", transform: updateJsonVersion },
  { path: "src-tauri/tauri.conf.json", transform: updateJsonVersion },
  { path: "installer/setup/tauri.conf.json", transform: updateJsonVersion },
  { path: "Cargo.toml", transform: updateWorkspaceCargoVersion },
  { path: "installer/setup/Cargo.toml", transform: updatePackageCargoVersion },
  { path: "installer/uninstall/Cargo.toml", transform: updatePackageCargoVersion },
  { path: "installer/setup/src/main.rs", transform: updateSetupMainRsFallback },
  { path: "installer/setup/ui/index.html", transform: updateSetupHtmlPlaceholder },
  { path: "Cargo.lock", transform: updateCargoLockText },
  { path: "installer/setup/Cargo.lock", transform: updateCargoLockText },
  { path: "installer/uninstall/Cargo.lock", transform: updateCargoLockText },
];
