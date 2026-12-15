/** GitHub 的 emoji shortcode：`:rocket:` → 🚀。
 *
 *  只收常用的一小撮：GitHub 有上千个，全表塞进包里不值当。认不出来的
 *  原样保留——写作时敲 `:foo:` 不该被吞掉。
 *
 *  Rust 侧 `talc-converter/src/parse/emoji.rs` 是同一份词表，两边必须一致；
 *  各自的测试盯着常用的那几个。 */

export const EMOJI: Record<string, string> = {
  smile: "😄",
  grin: "😁",
  joy: "😂",
  wink: "😉",
  thinking: "🤔",
  thumbsup: "👍",
  "+1": "👍",
  thumbsdown: "👎",
  "-1": "👎",
  clap: "👏",
  pray: "🙏",
  muscle: "💪",
  eyes: "👀",
  heart: "❤️",
  broken_heart: "💔",
  fire: "🔥",
  rocket: "🚀",
  sparkles: "✨",
  star: "⭐",
  zap: "⚡",
  bug: "🐛",
  tada: "🎉",
  warning: "⚠️",
  x: "❌",
  white_check_mark: "✅",
  heavy_check_mark: "✔️",
  checkered_flag: "🏁",
  construction: "🚧",
  hammer: "🔨",
  wrench: "🔧",
  gear: "⚙️",
  lock: "🔒",
  key: "🔑",
  bulb: "💡",
  memo: "📝",
  book: "📖",
  books: "📚",
  bookmark: "🔖",
  link: "🔗",
  paperclip: "📎",
  package: "📦",
  computer: "💻",
  iphone: "📱",
  chart_with_upwards_trend: "📈",
  chart_with_downwards_trend: "📉",
  calendar: "📅",
  clock1: "🕐",
  hourglass: "⌛",
  magnifying_glass_tilted_left: "🔍",
  mag: "🔍",
  globe_with_meridians: "🌐",
  earth_asia: "🌏",
  sunny: "☀️",
  cloud: "☁️",
  umbrella: "☂️",
  snowflake: "❄️",
  coffee: "☕",
  beer: "🍺",
  pizza: "🍕",
  apple: "🍎",
  cat: "🐱",
  dog: "🐶",
  octocat: "🐙",
  point_right: "👉",
  point_left: "👈",
  arrow_right: "➡️",
  arrow_left: "⬅️",
  white_circle: "⚪",
  red_circle: "🔴",
  large_blue_circle: "🔵",
  information_source: "ℹ️",
  question: "❓",
  exclamation: "❗",
  no_entry: "⛔",
  recycle: "♻️",
  seedling: "🌱",
  four_leaf_clover: "🍀",
  rainbow: "🌈",
  moon: "🌙",
};

const SHORTCODE = /:([a-z0-9_+-]+):/g;

/** 把一段文字里的 shortcode 换成字符。认不出来的保持原样。 */
export function replaceShortcodes(text: string): string {
  if (!text.includes(":")) return text;
  return text.replace(SHORTCODE, (whole, name: string) => EMOJI[name] ?? whole);
}

/** 扫出 shortcode 的位置：编辑器要在原位置换成字符，不能改文档内容。 */
export interface Shortcode {
  from: number;
  to: number;
  emoji: string;
}

export function scanShortcodes(text: string, offset: number): Shortcode[] {
  if (!text.includes(":")) return [];
  const out: Shortcode[] = [];
  SHORTCODE.lastIndex = 0;
  let match = SHORTCODE.exec(text);
  while (match) {
    const emoji = EMOJI[match[1]];
    if (emoji) {
      const from = offset + match.index;
      out.push({ from, to: from + match[0].length, emoji });
    }
    match = SHORTCODE.exec(text);
  }
  return out;
}
