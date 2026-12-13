//! TeX → Typst 数学。
//!
//! Typst 的数学语法与 TeX 很接近，但不认反斜杠命令。这里做一次结构化的转换：
//! 分式、根式、上下标、矩阵、文本、粗体走函数调用，其余符号查表换成 Unicode。
//! 查不到的命令不猜，记一条告警并按正体文本输出。

use super::super::docx::symbols;

pub struct Converted {
    pub body: String,
    pub approximated: Vec<String>,
}

pub fn convert(tex: &str) -> Converted {
    let mut parser = Parser {
        chars: tex.chars().collect(),
        at: 0,
        approximated: Vec::new(),
    };
    let body = parser.row(false);
    Converted {
        body,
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

    fn ahead(&self, text: &str) -> bool {
        self.chars
            .iter()
            .skip(self.at)
            .zip(text.chars())
            .all(|(left, right)| *left == right)
            && self.chars.len() - self.at >= text.chars().count()
    }

    fn skip_spaces(&mut self) {
        while matches!(self.peek(), Some(' ') | Some('\n') | Some('\t')) {
            self.at += 1;
        }
    }

    fn row(&mut self, closing: bool) -> String {
        let mut out = String::new();
        while let Some(ch) = self.peek() {
            match ch {
                '}' => {
                    if closing {
                        self.at += 1;
                    }
                    break;
                }
                '^' | '_' => {
                    self.at += 1;
                    let script = self.arg();
                    out.push(ch);
                    out.push_str(&script);
                }
                '\\' => {
                    if self.ahead("\\right") || self.ahead("\\end") || self.ahead("\\\\") {
                        break;
                    }
                    out.push_str(&self.command());
                }
                '{' => {
                    self.at += 1;
                    let inner = self.row(true);
                    out.push_str(&format!("({inner})"));
                }
                ' ' | '\n' | '\t' => {
                    self.at += 1;
                    out.push(' ');
                }
                _ => {
                    // Typst 的数学模式把连续字母当成一个标识符：`mc` 会报
                    // "unknown variable: mc"。TeX 里 `mc` 是两个变量，这里拆开。
                    if ch.is_ascii_alphabetic() {
                        let start = self.at;
                        while matches!(self.peek(), Some(next) if next.is_ascii_alphabetic()) {
                            self.at += 1;
                        }
                        let run: String = self.chars[start..self.at].iter().collect();
                        if run.chars().count() > 1 {
                            out.push_str(
                                &run.chars().map(String::from).collect::<Vec<_>>().join(" "),
                            );
                        } else {
                            out.push_str(&run);
                        }
                    } else {
                        self.at += 1;
                        out.push(ch);
                    }
                }
            }
        }
        out
    }

    /// 上下标的参数：单字符直接跟，长内容加括号。
    fn arg(&mut self) -> String {
        self.skip_spaces();
        match self.peek() {
            Some('{') => {
                self.at += 1;
                let inner = self.row(true);
                if inner.chars().count() <= 1 {
                    inner
                } else {
                    format!("({inner})")
                }
            }
            Some('\\') => {
                let value = self.command();
                if value.chars().count() <= 1 {
                    value
                } else {
                    format!("({value})")
                }
            }
            Some(ch) => {
                self.at += 1;
                ch.to_string()
            }
            None => String::new(),
        }
    }

    fn raw_group(&mut self) -> String {
        self.skip_spaces();
        if self.peek() != Some('{') {
            return String::new();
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

    fn command(&mut self) -> String {
        self.at += 1;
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
            if let Some(ch) = self.peek() {
                self.at += 1;
                name.push(ch);
            }
        }

        match name.as_str() {
            "frac" | "dfrac" | "tfrac" => {
                let num = self.arg();
                let den = self.arg();
                format!("frac({num}, {den})")
            }
            "sqrt" => {
                self.skip_spaces();
                if self.peek() == Some('[') {
                    self.at += 1;
                    let degree = self.row(false);
                    if self.peek() == Some(']') {
                        self.at += 1;
                    }
                    let body = self.arg();
                    format!("root({degree}, {body})")
                } else {
                    format!("sqrt({})", self.arg())
                }
            }
            "text" | "textrm" | "mbox" | "operatorname" => {
                let text = self.raw_group();
                format!("\"{}\"", text.replace('\\', "\\\\").replace('"', "\\\""))
            }
            "mathbf" | "bm" | "boldsymbol" => format!("bold({})", self.arg()),
            "mathrm" | "mathup" => format!("upright({})", self.arg()),
            "mathit" => self.arg(),
            "begin" => self.matrix(),
            "left" => self.delimited(),
            _ => {
                if let Some(text) = symbols::lookup(&name) {
                    return text.to_string();
                }
                self.approximated.push(name.clone());
                format!("upright(\"{name}\")")
            }
        }
    }

    /// `\left( ... \right)`：Typst 里括号本来就会跟着内容长，直接输出字符。
    fn delimited(&mut self) -> String {
        let begin = self.delimiter();
        let body = self.row(false);
        if self.ahead("\\right") {
            self.at += "\\right".len();
        }
        let end = self.delimiter();
        format!("{begin}{body}{end}")
    }

    fn delimiter(&mut self) -> String {
        self.skip_spaces();
        let mut name = String::new();
        if self.peek() == Some('\\') {
            self.at += 1;
            while let Some(ch) = self.peek() {
                if ch.is_alphabetic() {
                    name.push(ch);
                    self.at += 1;
                } else {
                    break;
                }
            }
            if name.is_empty() {
                if let Some(ch) = self.peek() {
                    self.at += 1;
                    name.push(ch);
                }
            }
        } else if let Some(ch) = self.peek() {
            self.at += 1;
            name.push(ch);
        }
        match symbols::delimiter(&name) {
            "." | "" => ".".to_string(),
            value => value.to_string(),
        }
    }

    fn matrix(&mut self) -> String {
        let env = self.raw_group();
        let mut rows: Vec<Vec<String>> = Vec::new();
        let mut row: Vec<String> = Vec::new();
        loop {
            let cell = self.row(false);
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
            self.at += 1;
        }

        // Typst 的数学模式把 `(` 当成分组，数组要显式切到代码模式（`#(...)`）
        let delimiter = match env.trim() {
            "pmatrix" => "#(\"(\", \")\")",
            "bmatrix" => "#(\"[\", \"]\")",
            "vmatrix" => "#(\"|\", \"|\")",
            "Bmatrix" => "#(\"{\", \"}\")",
            _ => "none",
        };
        let body = rows
            .iter()
            .map(|cells| cells.join(", "))
            .collect::<Vec<_>>()
            .join("; ");
        format!("mat(delim: {delimiter}, {body})")
    }
}

#[cfg(test)]
#[allow(clippy::panic)]
mod tests {
    use super::*;

    fn body(tex: &str) -> String {
        convert(tex).body
    }

    #[test]
    fn fraction_becomes_call() {
        assert_eq!(body(r"\frac{a}{b}"), "frac(a, b)");
    }

    #[test]
    fn scripts_get_parentheses_when_needed() {
        assert!(body(r"x^{n+1}").contains("^(n+1)"));
        assert!(body("x^2").contains("^2"));
    }

    #[test]
    fn sum_keeps_limits() {
        let out = body(r"\sum_{i=1}^{n} i");
        assert!(out.contains("∑"));
        assert!(out.contains("_(i=1)"));
        assert!(out.contains("^n"));
    }

    #[test]
    fn matrix_uses_mat() {
        let out = body(r"\begin{pmatrix} a & b \\ c & d \end{pmatrix}");
        assert!(out.starts_with("mat(delim: #(\"(\", \")\")"));
        assert!(out.contains("; "));
    }

    #[test]
    fn text_group_is_quoted() {
        assert_eq!(body(r"\text{当}"), "\"当\"");
    }

    #[test]
    fn unknown_command_is_reported() {
        let converted = convert(r"\weirdcmd");
        assert_eq!(converted.approximated, vec!["weirdcmd".to_string()]);
    }
}
