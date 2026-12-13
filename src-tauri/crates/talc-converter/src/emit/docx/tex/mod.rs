//! TeX → OMML。
//!
//! 只覆盖导出里真会出现的写法（分式、根式、上下标、求和积分、定界符、矩阵、
//! 重音、常用符号）。查不到的命令不猜：原样留成文本，并把名字交回调用方
//! 记一条告警——画错一个符号比少画一个更糟。

#[cfg(test)]
mod tests;

use super::omml;
use super::symbols;

pub struct Converted {
    /// 已经包好 `<m:oMath>` / `<m:oMathPara>` 的完整片段。
    pub omml: String,
    /// 没能精确转换的命令名，供导出报告列出。
    pub approximated: Vec<String>,
}

pub fn convert(tex: &str, display: bool) -> Converted {
    let mut parser = Parser {
        chars: tex.chars().collect(),
        at: 0,
        approximated: Vec::new(),
    };
    let body = parser.row(false).join("");
    Converted {
        omml: omml::wrap(&body, display),
        approximated: parser.approximated,
    }
}

struct Parser {
    chars: Vec<char>,
    at: usize,
    approximated: Vec<String>,
}

impl Parser {
    fn peek(&self) -> Option<char> {
        self.chars.get(self.at).copied()
    }

    fn skip_spaces(&mut self) {
        while matches!(self.peek(), Some(' ') | Some('\n') | Some('\t')) {
            self.at += 1;
        }
    }

    /// 从当前位置起是不是这段文本（不消费）。
    fn ahead(&self, text: &str) -> bool {
        self.chars
            .iter()
            .skip(self.at)
            .zip(text.chars())
            .all(|(left, right)| *left == right)
            && self.chars.len() - self.at >= text.chars().count()
    }

    /// 一行公式。`closing` 为真时把收尾的 `}` 吃掉。
    fn row(&mut self, closing: bool) -> Vec<String> {
        let mut out: Vec<String> = Vec::new();
        while let Some(ch) = self.peek() {
            match ch {
                '}' => {
                    if closing {
                        self.at += 1;
                    }
                    break;
                }
                '&' => break,
                '^' | '_' => {
                    self.script(ch, &mut out);
                }
                '\\' => {
                    if self.ahead("\\right") || self.ahead("\\end") || self.ahead("\\\\") {
                        break;
                    }
                    if let Some(element) = self.command() {
                        out.push(element);
                    }
                }
                '{' => {
                    self.at += 1;
                    let inner = self.row(true).join("");
                    if !inner.is_empty() {
                        out.push(inner);
                    }
                }
                ' ' | '\n' | '\t' => self.at += 1,
                _ => {
                    let mut text = String::new();
                    while let Some(next) = self.peek() {
                        if next.is_alphanumeric() || next == '.' {
                            text.push(next);
                            self.at += 1;
                        } else {
                            break;
                        }
                    }
                    if text.is_empty() {
                        text.push(ch);
                        self.at += 1;
                    }
                    out.push(omml::run(&text, false));
                }
            }
        }
        out
    }

    /// 上下标：`x^2`、`x_i`、`x_i^2`、`x^2_i` 都认。
    fn script(&mut self, kind: char, out: &mut Vec<String>) {
        self.at += 1;
        let base = out.pop().unwrap_or_else(|| omml::run("", false));
        let first = self.arg();
        let other = if kind == '^' { '_' } else { '^' };
        if self.peek() == Some(other) {
            self.at += 1;
            let second = self.arg();
            let (sub, sup) = if kind == '^' {
                (second, first)
            } else {
                (first, second)
            };
            out.push(omml::subsup(&base, &sub, &sup));
            return;
        }
        out.push(if kind == '^' {
            omml::sup(&base, &first)
        } else {
            omml::sub(&base, &first)
        });
    }

    /// 一个参数：`{...}`、单条命令或单个字符。
    fn arg(&mut self) -> String {
        self.skip_spaces();
        match self.peek() {
            Some('{') => {
                self.at += 1;
                self.row(true).join("")
            }
            Some('\\') => self.command().unwrap_or_default(),
            Some(ch) => {
                self.at += 1;
                omml::run(&ch.to_string(), false)
            }
            None => String::new(),
        }
    }

    /// `{...}` 里的原始文本（不解析）：`\text{}` 用。
    fn raw_group(&mut self) -> String {
        self.skip_spaces();
        if self.peek() != Some('{') {
            return self.peek().map(|ch| ch.to_string()).unwrap_or_default();
        }
        self.at += 1;
        let mut depth = 1;
        let mut text = String::new();
        while let Some(ch) = self.peek() {
            self.at += 1;
            match ch {
                '{' => depth += 1,
                '}' => {
                    depth -= 1;
                    if depth == 0 {
                        break;
                    }
                }
                _ => {}
            }
            if depth > 0 {
                text.push(ch);
            }
        }
        text
    }

    fn command(&mut self) -> Option<String> {
        self.at += 1; // 吃掉反斜杠
        let mut name = String::new();
        while let Some(ch) = self.peek() {
            if ch.is_alphabetic() {
                name.push(ch);
                self.at += 1;
            } else {
                break;
            }
        }
        if name.is_empty() {
            // `\{`、`\,`、`\%` 这类单字符命令
            let ch = self.peek()?;
            self.at += 1;
            name.push(ch);
        }

        match name.as_str() {
            "frac" | "dfrac" | "tfrac" => Some(omml::frac(&self.arg(), &self.arg())),
            "sqrt" => self.sqrt(),
            "left" => Some(self.left()),
            "begin" => Some(self.matrix()),
            "text" | "textrm" | "mbox" => Some(omml::run(&self.raw_group(), true)),
            "operatorname" => Some(omml::run(&self.raw_group(), true)),
            "mathrm" | "mathup" => Some(omml::run(&self.raw_group(), true)),
            "mathbf" | "bm" | "boldsymbol" => Some(self.styled("b")),
            "mathit" | "mathcal" | "mathbb" | "mathfrak" | "mathsf" => {
                Some(omml::run(&self.raw_group(), false))
            }
            "hat" | "widehat" => Some(omml::accent("\u{0302}", &self.arg())),
            "tilde" | "widetilde" => Some(omml::accent("\u{0303}", &self.arg())),
            "vec" => Some(omml::accent("\u{20D7}", &self.arg())),
            "dot" => Some(omml::accent("\u{0307}", &self.arg())),
            "ddot" => Some(omml::accent("\u{0308}", &self.arg())),
            "bar" => Some(omml::bar(&self.arg(), true)),
            "overline" => Some(omml::bar(&self.arg(), true)),
            "underline" => Some(omml::bar(&self.arg(), false)),
            "sum" => Some(self.nary("∑", true)),
            "prod" => Some(self.nary("∏", true)),
            "coprod" => Some(self.nary("∐", true)),
            "bigcup" => Some(self.nary("⋃", true)),
            "bigcap" => Some(self.nary("⋂", true)),
            "int" => Some(self.nary("∫", false)),
            "iint" => Some(self.nary("∬", false)),
            "iiint" => Some(self.nary("∭", false)),
            "oint" => Some(self.nary("∮", false)),
            _ => {
                if let Some(text) = symbols::lookup(&name) {
                    let plain = symbols::is_function(&name);
                    return Some(omml::run(text, plain));
                }
                self.approximated.push(name.clone());
                Some(omml::run(&name, true))
            }
        }
    }

    fn styled(&mut self, style: &str) -> String {
        let text = self.raw_group();
        if text.is_empty() {
            return String::new();
        }
        format!(
            r#"<m:r><m:rPr><m:sty m:val="{style}"/></m:rPr><m:t xml:space="preserve">{}</m:t></m:r>"#,
            text.replace('&', "&amp;")
                .replace('<', "&lt;")
                .replace('>', "&gt;")
        )
    }

    fn sqrt(&mut self) -> Option<String> {
        self.skip_spaces();
        let mut degree = None;
        if self.peek() == Some('[') {
            self.at += 1;
            let value = self.row(false).join("");
            if self.peek() == Some(']') {
                self.at += 1;
            }
            degree = Some(value);
        }
        let body = self.arg();
        Some(omml::radical(&body, degree.as_deref()))
    }

    fn nary(&mut self, chr: &str, limits: bool) -> String {
        let mut sub = String::new();
        let mut sup = String::new();
        loop {
            self.skip_spaces();
            match self.peek() {
                Some('_') => {
                    self.at += 1;
                    sub = self.arg();
                }
                Some('^') => {
                    self.at += 1;
                    sup = self.arg();
                }
                _ => break,
            }
        }
        let body = self.arg();
        omml::nary(chr, limits, &sub, &sup, &body)
    }

    /// `\left( ... \right)`。
    fn left(&mut self) -> String {
        let begin = self.delimiter_token();
        let body = self.row(false).join("");
        if self.ahead("\\right") {
            self.at += "\\right".len();
        }
        let end = self.delimiter_token();
        omml::delim(&begin, &end, &body)
    }

    /// 定界符可能写成 `\{`，也可能就是单个字符。
    fn delimiter_token(&mut self) -> String {
        self.skip_spaces();
        let mut name = String::new();
        if self.peek() == Some('\\') {
            self.at += 1;
            if let Some(ch) = self.peek() {
                if !ch.is_alphabetic() {
                    name.push(ch);
                    self.at += 1;
                } else {
                    while let Some(ch) = self.peek() {
                        if ch.is_alphabetic() {
                            name.push(ch);
                            self.at += 1;
                        } else {
                            break;
                        }
                    }
                }
            }
        } else if let Some(ch) = self.peek() {
            name.push(ch);
            self.at += 1;
        }
        symbols::delimiter(&name).to_string()
    }

    /// `\begin{matrix} ... \end{matrix}`，`&` 分列、`\\` 分行。
    ///
    /// `bmatrix` / `pmatrix` 这些"带括号"的环境要把网格包进 `m:d`：
    /// OMML 的 `m:m` 只是一个网格，括号是外层 delimiter 的属性。少了这一层，
    /// Word 里看到的就是一串挤在一起的数字（矩阵的括号整个消失）。
    fn matrix(&mut self) -> String {
        let env = self.raw_group();
        let mut rows: Vec<Vec<String>> = Vec::new();
        let mut row: Vec<String> = Vec::new();
        loop {
            let cell = self.row(false).join("");
            row.push(cell);
            self.skip_spaces();
            if self.peek() == Some('&') {
                self.at += 1;
                continue;
            }
            if self.ahead("\\\\") {
                self.at += 2;
                rows.push(std::mem::take(&mut row));
                continue;
            }
            if self.ahead("\\end") {
                self.at += "\\end".len();
                let _ = self.raw_group();
                rows.push(row);
                break;
            }
            if self.peek().is_none() {
                rows.push(row);
                break;
            }
            // 兜底：不认识的分隔，往前挪一格免得死循环
            self.at += 1;
        }
        let grid = omml::matrix(&rows);
        match env.trim() {
            "pmatrix" => omml::delim("(", ")", &grid),
            "bmatrix" => omml::delim("[", "]", &grid),
            "Bmatrix" => omml::delim("{", "}", &grid),
            "vmatrix" => omml::delim("|", "|", &grid),
            "Vmatrix" => omml::delim("‖", "‖", &grid),
            "cases" => omml::delim("{", "", &grid),
            _ => grid,
        }
    }
}
