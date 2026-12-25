import versionConfig from "../../version.json";

/** 预发布通道：A → alpha，B → beta，其余（R / 空字符串 / false）为正式版（无后缀）。 */
export type ReleaseChannel = "alpha" | "beta" | null;

export interface VersionConfig {
  /** 基础版本号（主版本.次版本.修订号），不带 v 前缀与预发布后缀。 */
  version: string;
  /** "A" | "B" 开启预发布后缀；"" / "R" / false / 留空为正式版。 */
  isBetaAlpha?: string | boolean | null;
  /** 跟在 beta / alpha 后面的编号，例如 BetaAlphaVersion = 1 → alpha-1。 */
  BetaAlphaVersion?: string | number | null;
}

export interface VersionInfo {
  base: string;
  channel: ReleaseChannel;
  suffixNumber: string | null;
  /** 完整语义化版本号，如 0.1.0-alpha-1 或 0.1.0。 */
  version: string;
  /** 对应的 Git tag，如 v0.1.0-alpha-1。 */
  tag: string;
  isPrerelease: boolean;
  /** 胶囊上显示的短标签（如 Alpha 1），正式版为 null。 */
  channelLabel: string | null;
}

/** 把 isBetaAlpha 归一化成通道；大小写均可，R / 空 / false 一律视为正式版。 */
export function resolveChannel(value: string | boolean | null | undefined): ReleaseChannel {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "a" || normalized === "alpha") return "alpha";
  if (normalized === "b" || normalized === "beta") return "beta";
  return null;
}

export function computeVersionInfo(config: VersionConfig): VersionInfo {
  const base = String(config.version).trim().replace(/^v/i, "");
  const channel = resolveChannel(config.isBetaAlpha);
  const rawNumber = config.BetaAlphaVersion;
  const hasNumber =
    rawNumber !== undefined && rawNumber !== null && String(rawNumber).trim() !== "";
  const suffixNumber = channel !== null && hasNumber ? String(rawNumber).trim() : null;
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
    channelLabel:
      labelName === null ? null : suffixNumber ? `${labelName} ${suffixNumber}` : labelName,
  };
}

/** 全局唯一版本信息：构建时由 Vite 直接打包自根目录 version.json。 */
export const APP_VERSION_INFO: VersionInfo = computeVersionInfo(versionConfig);
