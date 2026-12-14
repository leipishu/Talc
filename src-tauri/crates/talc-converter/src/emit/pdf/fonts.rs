//! 系统字体索引。扫一次，进程内共享。
//!
//! Typst 需要 `Font`（已解析的字形表）而不是文件路径，所以这里先用 fontdb
//! 按族名找到文件，再把字节交给 `Font::iter`。只挑导出真会用到的那几族：
//! 全量加载会把几百兆字体读进内存，而导出只需要正文、等宽与西文三档。

use std::sync::OnceLock;

use typst::foundations::Bytes;
use typst::text::{Font, FontBook};

pub struct Fonts {
    pub book: FontBook,
    pub fonts: Vec<Font>,
}

/// 中文 → 西文 → 等宽。第一个能加载的族胜出。
const CANDIDATES: [&str; 3] = ["Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC"];
const LATIN: [&str; 3] = ["Georgia", "Times New Roman", "DejaVu Serif"];
const MONO: [&str; 3] = ["Consolas", "Menlo", "DejaVu Sans Mono"];
/// 符号兜底：☑ ☐ 这类 dingbat 与数学箭头不在正文字体里，没有它就会渲染成方框。
const SYMBOLS: [&str; 3] = ["Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols 2"];
/// 公式必须有带 MATH 表的字体，否则 Typst 会报 no-font-could-be-found。
/// 左边是 fontdb 里的族名，右边是 Typst 的 FontBook 键（小写）。
const MATH: [(&str, &str); 4] = [
    ("Cambria Math", "cambria math"),
    ("Latin Modern Math", "latin modern math"),
    ("STIX Two Math", "stix two math"),
    ("Noto Sans Math", "noto sans math"),
];

/// 已加载的族名（小写，与 FontBook 的键一致）。
pub fn families() -> Vec<&'static str> {
    shared().book.families().map(|(name, _)| name).collect()
}

/// 公式字体：按候选顺序挑出系统里真有的那几个。
///
/// 直接把候选全写进文档会让 Typst 对每个缺失的族报一条
/// "unknown font family"，用户看到一堆无意义的告警。
pub fn math_families() -> Vec<&'static str> {
    let available: Vec<String> = families()
        .iter()
        .map(|name| name.to_ascii_lowercase())
        .collect();
    MATH.iter()
        .map(|(_, key)| *key)
        .filter(|key| available.iter().any(|name| name == key))
        .collect()
}

pub fn shared() -> &'static Fonts {
    static FONTS: OnceLock<Fonts> = OnceLock::new();
    FONTS.get_or_init(build)
}

fn build() -> Fonts {
    let mut database = fontdb::Database::new();
    database.load_system_fonts();

    let mut fonts: Vec<Font> = Vec::new();
    let math: Vec<&str> = MATH.iter().map(|(name, _)| *name).collect();
    for group in [
        &CANDIDATES[..],
        &LATIN[..],
        &MONO[..],
        &SYMBOLS[..],
        &math[..],
    ] {
        for family in group {
            if load_family(&database, family, &mut fonts) {
                break;
            }
        }
    }

    let book = FontBook::from_fonts(&fonts);
    Fonts { book, fonts }
}

/// 加载一族里的所有字重。返回是否加载到至少一个字面。
fn load_family(database: &fontdb::Database, family: &str, fonts: &mut Vec<Font>) -> bool {
    let query = fontdb::Query {
        families: &[fontdb::Family::Name(family)],
        ..Default::default()
    };
    let ids = database
        .query(&query)
        .map(|id| vec![id])
        .unwrap_or_default();
    // `query` 只给最匹配的一个；同一族的粗体/斜体要单独按字重找
    let mut loaded = false;
    for id in ids {
        loaded |= push_face(database, id, fonts);
    }
    if !loaded {
        return false;
    }
    // 补齐常用字重：正文、粗体、斜体、粗斜体
    for (weight, style) in [
        (fontdb::Weight::BOLD, fontdb::Style::Normal),
        (fontdb::Weight::NORMAL, fontdb::Style::Italic),
        (fontdb::Weight::BOLD, fontdb::Style::Italic),
    ] {
        let query = fontdb::Query {
            families: &[fontdb::Family::Name(family)],
            weight,
            style,
            ..Default::default()
        };
        if let Some(id) = database.query(&query) {
            push_face(database, id, fonts);
        }
    }
    true
}

fn push_face(database: &fontdb::Database, id: fontdb::ID, fonts: &mut Vec<Font>) -> bool {
    let mut added = false;
    database.with_face_data(id, |data, index| {
        let parsed: Vec<Font> = Font::iter(Bytes::new(data.to_vec()))
            .filter(|font| font.index() == index)
            .collect();
        if parsed.is_empty() {
            // 集合字体（ttc）里 index 对不上时，整包收下
            fonts.extend(Font::iter(Bytes::new(data.to_vec())));
            added = true;
        } else {
            fonts.extend(parsed);
            added = true;
        }
    });
    added
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_at_least_one_font() {
        let fonts = shared();
        assert!(!fonts.fonts.is_empty(), "系统里一个字体都没找到");
        assert!(fonts.book.families().count() > 0);
    }
}
