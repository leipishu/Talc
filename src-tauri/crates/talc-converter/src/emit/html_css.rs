//! 独立 HTML 的样式表。
//!
//! 不引 `src/styles/panels.css`：那份是应用外壳的一部分，依赖 CSS 变量、`color-mix()`
//! 与暗色切换，导出的文件要在别人的浏览器和邮件客户端里也能看。这里只写排版本体，
//! 颜色值由 `theme.rs` 注入，和 Word/PDF 用同一份令牌。

use crate::api::Paper;
use crate::theme::Theme;

const TEMPLATE: &str = r#"
:root {
  color-scheme: %%scheme%%;
  --paper: %%paper%%;
  --ink: %%ink%%;
  --ink-strong: %%ink_strong%%;
  --muted: %%muted%%;
  --inset: %%inset%%;
  --stroke: %%stroke%%;
  --accent: %%accent%%;
  --code-ink: %%code_ink%%;
  --code-wash: %%code_wash%%;
  --link: %%link%%;
  --note: %%note%%;
  --tip: %%tip%%;
  --important: %%important%%;
  --warning: %%warning%%;
  --caution: %%caution%%;
  --measure: 820px;
  --body: %%body_px%%px;
  --code: %%code_px%%px;
  --line: %%line%%;
  --image-width: %%image_width%%;
}
* { box-sizing: border-box; }
html { background: var(--paper); }
body {
  margin: 0;
  padding: 48px 24px 72px;
  background: var(--paper);
  color: var(--ink);
  font-family: "PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", -apple-system,
    "Segoe UI", system-ui, sans-serif;
  font-size: var(--body);
  line-height: var(--line);
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
.doc { max-width: var(--measure); margin: 0 auto; }
.doc > *:first-child { margin-top: 0; }

h1, h2, h3, h4, h5, h6 {
  color: var(--ink-strong);
  line-height: 1.3;
  margin: 1.6em 0 0.6em;
  font-weight: 650;
  letter-spacing: -0.01em;
}
h1 { font-size: 2.05em; margin-top: 0; }
h2 { font-size: 1.58em; }
h3 { font-size: 1.3em; }
h4 { font-size: 1.14em; }
h5 { font-size: 1.04em; }
h6 { font-size: 1em; color: var(--muted); }

p { margin: 0.85em 0; }
strong { color: var(--ink-strong); font-weight: 650; }
a { color: var(--link); text-decoration: none; border-bottom: 1px solid transparent; }
a:hover { border-bottom-color: currentColor; }
hr { border: 0; border-top: 1px solid var(--stroke); margin: 2em 0; }

ul, ol { margin: 0.85em 0; padding-left: 1.6em; }
li { margin: 0.28em 0; }
li > p { margin: 0.2em 0; }

blockquote {
  margin: 1.1em 0;
  padding: 0.1em 0 0.1em 1em;
  border-left: 3px solid var(--accent);
  color: var(--muted);
}
blockquote blockquote {
  margin: 0.6em 0;
  padding-left: 0.9em;
  border-left: 2px solid var(--stroke);
  color: var(--ink);
}

.callout {
  margin: 1.2em 0;
  padding: 12px 16px;
  border-left: 3px solid var(--accent);
  border-radius: 0 6px 6px 0;
  background: var(--inset);
}
.callout__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 650;
  margin-bottom: 0.4em;
}
.callout__title .octicon { width: 16px; height: 16px; }
.callout > *:last-child { margin-bottom: 0; }
.callout--note { --tone: var(--note); }
.callout--tip { --tone: var(--tip); }
.callout--important { --tone: var(--important); }
.callout--warning { --tone: var(--warning); }
.callout--caution { --tone: var(--caution); }
.callout--note, .callout--tip, .callout--important, .callout--warning, .callout--caution {
  border-left-color: var(--tone);
  background: color-mix(in srgb, var(--tone) 12%, var(--paper));
}
.callout__title { color: var(--tone); }

/* VitePress / VuePress 的 ::: 容器：圆角浅底 + 描边 + 顶部标题块，与直观编辑器一致 */
.container {
  margin: 16px 0;
  border-radius: 8px;
  background: color-mix(in srgb, var(--tone) 10%, var(--paper));
  border: 1px solid color-mix(in srgb, var(--tone) 45%, var(--paper));
  overflow: hidden;
}
/* 标题块无下边框，正文紧贴标题：与直观编辑器 containerHeaderStyle 的 border-bottom:none 一致 */
.container__title {
  padding: 10px 16px 0;
  font-weight: 650;
  color: var(--tone);
  background: color-mix(in srgb, var(--tone) 10%, var(--paper));
}
.container__body { padding: 0 16px 12px; }
.container__body > *:first-child { margin-top: 0; }
.container__body > *:last-child { margin-bottom: 0; }
.container--tip { --tone: var(--tip); }
.container--info { --tone: var(--note); }
.container--warning { --tone: var(--warning); }
.container--danger { --tone: var(--caution); }
.container--details { --tone: var(--muted); }

code {
  font-family: "Sarasa Mono SC", "Noto Sans Mono CJK SC", "Cascadia Mono", "JetBrains Mono",
    Consolas, "Microsoft YaHei", monospace;
  font-size: 0.9em;
  /* 行内代码与应用内一致：文字取强调色，底色取强调色的淡洗 */
  color: var(--code-ink);
  background: var(--code-wash);
  padding: 0.12em 0.36em;
  border-radius: 4px;
}
pre {
  margin: 1.1em 0;
  padding: 14px 16px;
  background: var(--inset);
  border: 1px solid var(--stroke);
  border-radius: 8px;
  overflow-x: auto;
  line-height: 1.55;
  /* 长代码块允许跨页；clone 让每一页的碎片都带着自己的圆角与背景，
     而不是上一页切一半、下一页裸着黑字。 */
  break-inside: auto;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}
/* 代码块里的 code 是纯容器，高亮片段自己带颜色，不套行内代码的强调色 */
pre code { background: none; padding: 0; font-size: var(--code); color: inherit; }
/* 代码块的语言标签：单独一行压在代码上方，不挤在第一行里 */
.code-lang {
  display: block;
  margin-bottom: 6px;
  font-size: 0.78em;
  color: var(--muted);
  text-transform: lowercase;
}

.table-wrap { margin: 1.2em 0; overflow-x: auto; }
table { border-collapse: collapse; width: 100%; font-size: 0.96em; }
th, td { padding: 7px 10px; text-align: left; vertical-align: top; }
th {
  font-weight: 650;
  color: var(--ink-strong);
  background: var(--inset);
  border-bottom: 1px solid var(--stroke);
}
td { border-bottom: 1px solid var(--stroke); }
tbody tr:last-child td { border-bottom: 0; }

figure { margin: 1.4em 0; text-align: center; }
.doc img { max-width: var(--image-width, 100%); height: auto; }
figure img, figure svg { max-width: var(--image-width, 100%); height: auto; }
.diagram svg { max-width: var(--image-width, 100%); height: auto; }
.image-missing {
  display: inline-block;
  padding: 0.4em 0.8em;
  border: 1px dashed var(--stroke);
  border-radius: 6px;
  color: var(--muted);
  font-size: 0.9em;
}

.math--block { margin: 1.1em 0; text-align: center; overflow-x: auto; }
.math-tex { font-size: 0.95em; }

.footnotes { margin-top: 3em; padding-top: 1em; border-top: 1px solid var(--stroke); font-size: 0.92em; color: var(--muted); }
.footnotes ol { padding-left: 1.3em; }
.fn-ref a { text-decoration: none; }

.toc {
  margin: 0 0 2.2em;
  padding: 14px 18px;
  background: var(--inset);
  border-radius: 8px;
  font-size: 0.95em;
}
.toc ol { list-style: none; margin: 0; padding: 0; }
.toc li { margin: 0.24em 0; }
.toc__l2 { padding-left: 1.1em; }
.toc__l3 { padding-left: 2.2em; }
.toc a { color: var(--ink); }
.toc a:hover { color: var(--link); }

@media print {
  body { padding: 0; }
  .toc { break-after: page; }
  pre, .table-wrap { overflow: visible; }
  /* 不给 pre 设 break-inside: avoid：一整块长代码会被推到下一页，
     前面留下大片空白。跨页时每页仍是完整的圆角框。 */
  pre { white-space: pre-wrap; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
  .code-lang { break-after: avoid; }
  h1, h2, h3, h4 { break-after: avoid; }
  table, figure { break-inside: avoid; }
}
@page { size: %%page_size%%; margin: %%margin%%mm; }
"#;

pub fn stylesheet(theme: &Theme, paper: Paper, margin_mm: f32, image_width: f32) -> String {
    let dark = theme.paper.r < 0x80;
    let mut css = TEMPLATE.to_string();
    let pairs: [(&str, String); 19] = [
        (
            "%%scheme%%",
            if dark { "dark".into() } else { "light".into() },
        ),
        ("%%paper%%", theme.paper.css()),
        ("%%ink%%", theme.ink.css()),
        ("%%ink_strong%%", theme.ink_strong.css()),
        ("%%muted%%", theme.muted.css()),
        ("%%inset%%", theme.inset.css()),
        ("%%stroke%%", theme.stroke.css()),
        ("%%accent%%", theme.accent.css()),
        ("%%code_ink%%", theme.accent.css()),
        ("%%code_wash%%", theme.paper.mix(theme.accent, 0.12).css()),
        ("%%link%%", theme.link.css()),
        ("%%note%%", theme.callouts[0].css()),
        ("%%tip%%", theme.callouts[1].css()),
        ("%%important%%", theme.callouts[2].css()),
        ("%%warning%%", theme.callouts[3].css()),
        ("%%caution%%", theme.callouts[4].css()),
        ("%%body_px%%", format!("{:.1}", theme.body_pt * 4.0 / 3.0)),
        ("%%code_px%%", format!("{:.1}", theme.code_pt * 4.0 / 3.0)),
        (
            "%%image_width%%",
            format!("{:.0}%", image_width.clamp(40.0, 100.0)),
        ),
    ];
    for (token, value) in pairs {
        css = css.replace(token, &value);
    }
    let (size, margin) = print_rules(paper, margin_mm);
    css = css.replace("%%page_size%%", &size);
    css = css.replace("%%margin%%", &margin);
    css = css.replace("%%line%%", &format!("{:.2}", theme.line_height));
    css
}

/// 纸张与页边距只在打印时生效（`@page`），屏幕上看不出差别。
pub fn print_rules(paper: Paper, margin_mm: f32) -> (String, String) {
    let size = match paper {
        Paper::A4 => "A4",
        Paper::Letter => "Letter",
    };
    (size.to_string(), format!("{margin_mm:.0}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::theme::LIGHT;

    #[test]
    fn every_token_is_replaced() {
        let css = stylesheet(&LIGHT, Paper::A4, 20.0, 80.0);
        assert!(!css.contains("%%"), "还有没替换掉的占位符");
        assert!(css.contains("#2b2b2e"));
        assert!(css.contains("size: A4"));
    }
}
