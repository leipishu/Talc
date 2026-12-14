//! GitHub 的 emoji shortcode：`:rocket:` → 🚀。
//!
//! 词表与前端 `src/ext/emoji.ts` 保持一致。只收常用的一小撮：GitHub 有上千个，
//! 全表塞进来不值当；认不出来的原样保留，写作时敲 `:foo:` 不该被吞掉。

/// shortcode（不含冒号）→ 字符。顺序不影响行为，按语义分组便于对照。
const EMOJI: &[(&str, &str)] = &[
    ("smile", "😄"),
    ("grin", "😁"),
    ("joy", "😂"),
    ("wink", "😉"),
    ("thinking", "🤔"),
    ("thumbsup", "👍"),
    ("+1", "👍"),
    ("thumbsdown", "👎"),
    ("-1", "👎"),
    ("clap", "👏"),
    ("pray", "🙏"),
    ("muscle", "💪"),
    ("eyes", "👀"),
    ("heart", "❤️"),
    ("broken_heart", "💔"),
    ("fire", "🔥"),
    ("rocket", "🚀"),
    ("sparkles", "✨"),
    ("star", "⭐"),
    ("zap", "⚡"),
    ("bug", "🐛"),
    ("tada", "🎉"),
    ("warning", "⚠️"),
    ("x", "❌"),
    ("white_check_mark", "✅"),
    ("heavy_check_mark", "✔️"),
    ("checkered_flag", "🏁"),
    ("construction", "🚧"),
    ("hammer", "🔨"),
    ("wrench", "🔧"),
    ("gear", "⚙️"),
    ("lock", "🔒"),
    ("key", "🔑"),
    ("bulb", "💡"),
    ("memo", "📝"),
    ("book", "📖"),
    ("books", "📚"),
    ("bookmark", "🔖"),
    ("link", "🔗"),
    ("paperclip", "📎"),
    ("package", "📦"),
    ("computer", "💻"),
    ("iphone", "📱"),
    ("chart_with_upwards_trend", "📈"),
    ("chart_with_downwards_trend", "📉"),
    ("calendar", "📅"),
    ("clock1", "🕐"),
    ("hourglass", "⌛"),
    ("magnifying_glass_tilted_left", "🔍"),
    ("mag", "🔍"),
    ("globe_with_meridians", "🌐"),
    ("earth_asia", "🌏"),
    ("sunny", "☀️"),
    ("cloud", "☁️"),
    ("umbrella", "☂️"),
    ("snowflake", "❄️"),
    ("coffee", "☕"),
    ("beer", "🍺"),
    ("pizza", "🍕"),
    ("apple", "🍎"),
    ("cat", "🐱"),
    ("dog", "🐶"),
    ("octocat", "🐙"),
    ("point_right", "👉"),
    ("point_left", "👈"),
    ("arrow_right", "➡️"),
    ("arrow_left", "⬅️"),
    ("white_circle", "⚪"),
    ("red_circle", "🔴"),
    ("large_blue_circle", "🔵"),
    ("information_source", "ℹ️"),
    ("question", "❓"),
    ("exclamation", "❗"),
    ("no_entry", "⛔"),
    ("recycle", "♻️"),
    ("seedling", "🌱"),
    ("four_leaf_clover", "🍀"),
    ("rainbow", "🌈"),
    ("moon", "🌙"),
];

fn lookup(name: &str) -> Option<&'static str> {
    EMOJI
        .iter()
        .find(|(key, _)| *key == name)
        .map(|(_, value)| *value)
}

/// 把一段文字里的 shortcode 换成字符。认不出来的保持原样。
pub fn replace(text: &str) -> String {
    if !text.contains(':') {
        return text.to_string();
    }
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(start) = rest.find(':') {
        out.push_str(&rest[..start]);
        let tail = &rest[start + 1..];
        let found = tail.find(':').filter(|end| *end > 0);
        match found {
            Some(end) => {
                let name = &tail[..end];
                let valid = name
                    .chars()
                    .all(|ch| ch.is_ascii_lowercase() || ch.is_ascii_digit() || "+_-".contains(ch));
                match (valid, lookup(name)) {
                    (true, Some(emoji)) => {
                        out.push_str(emoji);
                        rest = &tail[end + 1..];
                    }
                    _ => {
                        out.push(':');
                        rest = tail;
                    }
                }
            }
            None => {
                out.push(':');
                rest = tail;
            }
        }
    }
    out.push_str(rest);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn known_shortcodes_are_replaced() {
        assert_eq!(replace(":rocket: 起飞"), "🚀 起飞");
        assert_eq!(replace(":x: 与 :white_check_mark:"), "❌ 与 ✅");
    }

    #[test]
    fn unknown_and_unpaired_shortcodes_survive() {
        assert_eq!(replace(":nosuchemoji:"), ":nosuchemoji:");
        assert_eq!(replace("时间 10:30 开会"), "时间 10:30 开会");
    }
}
