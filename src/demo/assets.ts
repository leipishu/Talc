import coverWalk from "./content/assets/cover-walk.svg?raw";
import coverFrontage from "./content/assets/cover-frontage.svg?raw";
import coverText from "./content/assets/cover-text.svg?raw";
import coverSystems from "./content/assets/cover-systems.svg?raw";
import walkMap from "./content/assets/walkability-map.svg?raw";
import pocketPark from "./content/assets/pocket-park.svg?raw";

export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

interface ImageAsset {
  name: string;
  rel: string;
  svg: string;
  url: string;
  width: number;
  height: number;
}

function make(name: string, rel: string, svg: string, width = 1280, height = 800): ImageAsset {
  return { name, rel, svg, url: svgDataUrl(svg), width, height };
}

export const IMAGE_ASSETS: ImageAsset[] = [
  make("cover-walk.svg", "static/images/cover-walk.svg", coverWalk),
  make("cover-frontage.svg", "static/images/cover-frontage.svg", coverFrontage),
  make("cover-text.svg", "static/images/cover-text.svg", coverText),
  make("cover-systems.svg", "static/images/cover-systems.svg", coverSystems),
  make("walkability-map.svg", "static/images/walkability-map.svg", walkMap, 1200, 720),
  make("口袋公园草图.svg", "附件/口袋公园草图.svg", pocketPark, 960, 640),
  make("街区立面参考.svg", "附件/街区立面参考.svg", coverFrontage),
];

export function findImage(path: string): ImageAsset | null {
  const normalized = path.replace(/\\/g, "/");
  const file = normalized.split("/").pop() ?? "";
  return (
    IMAGE_ASSETS.find((item) => normalized.endsWith(`/${item.rel}`)) ??
    IMAGE_ASSETS.find((item) => item.name === file || item.name === path) ??
    null
  );
}

export function convertMockFileSrc(path: string): string {
  if (/^(?:data:|blob:|https?:)/i.test(path)) return path;
  const found = findImage(path);
  return found ? found.url : path;
}

export function themePreviewUrl(bg: string, ink: string, accent: string, label: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 280"><rect width="480" height="280" fill="${bg}"/><rect x="0" y="0" width="480" height="30" fill="${accent}" opacity="0.16"/><circle cx="22" cy="15" r="5" fill="${accent}"/><rect x="40" y="54" width="180" height="18" rx="4" fill="${ink}"/><rect x="40" y="86" width="400" height="8" rx="3" fill="${ink}" opacity="0.24"/><rect x="40" y="104" width="360" height="8" rx="3" fill="${ink}" opacity="0.24"/><rect x="40" y="122" width="380" height="8" rx="3" fill="${ink}" opacity="0.24"/><rect x="40" y="154" width="140" height="86" rx="8" fill="${accent}" opacity="0.22"/><rect x="200" y="154" width="240" height="10" rx="4" fill="${ink}" opacity="0.4"/><rect x="200" y="178" width="220" height="8" rx="3" fill="${ink}" opacity="0.2"/><rect x="200" y="196" width="190" height="8" rx="3" fill="${ink}" opacity="0.2"/><text x="40" y="264" font-family="sans-serif" font-size="13" fill="${ink}" opacity="0.65">${label}</text></svg>`;
  return svgDataUrl(svg);
}
