//! Unified diff → structured rows.
//!
//! The frontend used to split `git diff` output on the fly, which meant every
//! render re-parsed the whole patch and every row was an anonymous string. The
//! parser lives here instead: line numbers, hunk bounds and file status are
//! resolved once, and the UI only has to lay rows out.
//!
//! It is deliberately tolerant. Git output is not a strict grammar — paths may
//! be quoted, hunks may be truncated by `--stat`, binary patches have no body —
//! so anything unrecognised is skipped rather than aborting the parse.

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct DiffLine {
    /// `add` | `del` | `ctx`
    pub kind: &'static str,
    /// 1-based line number in the old file; `None` for added rows.
    pub old: Option<u32>,
    /// 1-based line number in the new file; `None` for deleted rows.
    pub new: Option<u32>,
    pub text: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Hunk {
    pub old_start: u32,
    pub old_lines: u32,
    pub new_start: u32,
    pub new_lines: u32,
    /// Text after the closing `@@`, usually the enclosing function or heading.
    pub section: String,
    pub lines: Vec<DiffLine>,
}

#[derive(Debug, Clone, Serialize)]
pub struct FileDiff {
    pub old_path: String,
    pub new_path: String,
    /// `modified` | `added` | `deleted` | `renamed` | `copied`
    pub status: &'static str,
    pub binary: bool,
    pub add: u32,
    pub del: u32,
    pub hunks: Vec<Hunk>,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct Diff {
    pub files: Vec<FileDiff>,
    pub add: u32,
    pub del: u32,
}

impl Diff {
    pub fn is_empty(&self) -> bool {
        self.files.is_empty()
    }
}

/// Strip the `a/` or `b/` prefix and the quotes git adds for odd paths.
fn clean_path(raw: &str) -> String {
    let trimmed = raw.trim();
    let unquoted = if trimmed.len() >= 2 && trimmed.starts_with('"') && trimmed.ends_with('"') {
        &trimmed[1..trimmed.len() - 1]
    } else {
        trimmed
    };
    let without_prefix = unquoted
        .strip_prefix("a/")
        .or_else(|| unquoted.strip_prefix("b/"))
        .unwrap_or(unquoted);
    without_prefix.replace("\\\\", "\\")
}

/// `diff --git a/x b/x` → (x, x). Paths containing ` b/` are ambiguous, but the
/// `---`/`+++` lines that follow always win, so a best-effort split is enough.
fn split_git_header(line: &str) -> (String, String) {
    let rest = line.trim_start_matches("diff --git ");
    if let Some(index) = rest.find(" b/") {
        let (left, right) = rest.split_at(index);
        return (clean_path(left), clean_path(right.trim_start()));
    }
    let single = clean_path(rest);
    (single.clone(), single)
}

fn parse_range(raw: &str) -> (u32, u32) {
    let mut parts = raw.splitn(2, ',');
    let start = parts.next().and_then(|v| v.parse().ok()).unwrap_or(0);
    let count = parts.next().and_then(|v| v.parse().ok()).unwrap_or(1);
    (start, count)
}

fn parse_hunk_header(line: &str) -> Option<Hunk> {
    // @@ -12,3 +12,4 @@ optional section
    let body = line.strip_prefix("@@")?;
    let end = body.find("@@")?;
    let (ranges, section) = body.split_at(end);
    let section = section.trim_start_matches("@@").trim().to_string();

    let mut cursor = ranges.split_whitespace();
    let old = cursor.next()?.strip_prefix('-')?;
    let new = cursor.next()?.strip_prefix('+')?;
    let (old_start, old_lines) = parse_range(old);
    let (new_start, new_lines) = parse_range(new);

    Some(Hunk {
        old_start,
        old_lines,
        new_start,
        new_lines,
        section,
        lines: Vec::new(),
    })
}

struct State {
    files: Vec<FileDiff>,
    current: Option<FileDiff>,
    hunk: Option<Hunk>,
    old_no: u32,
    new_no: u32,
}

impl State {
    fn flush_hunk(&mut self) {
        let Some(hunk) = self.hunk.take() else { return };
        if let Some(file) = self.current.as_mut() {
            file.hunks.push(hunk);
        }
    }

    fn flush_file(&mut self) {
        self.flush_hunk();
        let Some(mut file) = self.current.take() else {
            return;
        };
        if file.new_path.is_empty() {
            file.new_path = file.old_path.clone();
        }
        self.files.push(file);
    }

    fn file(&mut self) -> Option<&mut FileDiff> {
        self.current.as_mut()
    }

    fn push_line(&mut self, kind: &'static str, text: String) {
        let Some(hunk) = self.hunk.as_mut() else {
            return;
        };
        let (old, new) = match kind {
            "add" => {
                let line = self.new_no;
                self.new_no += 1;
                if let Some(file) = self.current.as_mut() {
                    file.add += 1;
                }
                (None, Some(line))
            }
            "del" => {
                let line = self.old_no;
                self.old_no += 1;
                if let Some(file) = self.current.as_mut() {
                    file.del += 1;
                }
                (Some(line), None)
            }
            _ => {
                let old = self.old_no;
                let new = self.new_no;
                self.old_no += 1;
                self.new_no += 1;
                (Some(old), Some(new))
            }
        };
        hunk.lines.push(DiffLine {
            kind,
            old,
            new,
            text,
        });
    }
}

/// Parse `git diff` / `git show` output. Never fails: malformed input yields
/// whatever was understood before the first bad line.
pub fn parse(raw: &str) -> Diff {
    let mut state = State {
        files: Vec::new(),
        current: None,
        hunk: None,
        old_no: 0,
        new_no: 0,
    };

    for line in raw.split('\n') {
        if line.starts_with("diff --git ") {
            state.flush_file();
            let (old_path, new_path) = split_git_header(line);
            state.current = Some(FileDiff {
                old_path,
                new_path,
                status: "modified",
                binary: false,
                add: 0,
                del: 0,
                hunks: Vec::new(),
            });
            continue;
        }

        if state.current.is_none() {
            continue;
        }

        if line.starts_with("@@") {
            state.flush_hunk();
            if let Some(hunk) = parse_hunk_header(line) {
                state.old_no = hunk.old_start;
                state.new_no = hunk.new_start;
                state.hunk = Some(hunk);
            }
            continue;
        }

        // A hunk body is only meaningful between two `@@` markers.
        if state.hunk.is_some() {
            let first = line.chars().next();
            match first {
                Some('+') => {
                    state.push_line("add", line[1..].to_string());
                    continue;
                }
                Some('-') => {
                    state.push_line("del", line[1..].to_string());
                    continue;
                }
                Some(' ') => {
                    state.push_line("ctx", line[1..].to_string());
                    continue;
                }
                Some('\\') => continue, // "\ No newline at end of file"
                _ => {}
            }
        }

        if let Some(path) = line.strip_prefix("--- ") {
            state.flush_hunk();
            let cleaned = clean_path(path);
            if let Some(file) = state.file() {
                file.old_path = if cleaned == "/dev/null" {
                    String::new()
                } else {
                    cleaned
                };
            }
            continue;
        }
        if let Some(path) = line.strip_prefix("+++ ") {
            let cleaned = clean_path(path);
            if let Some(file) = state.file() {
                file.new_path = if cleaned == "/dev/null" {
                    String::new()
                } else {
                    cleaned
                };
            }
            continue;
        }

        if let Some(file) = state.file() {
            if line.starts_with("new file mode") {
                file.status = "added";
            } else if line.starts_with("deleted file mode") {
                file.status = "deleted";
            } else if line.starts_with("rename from ") {
                file.status = "renamed";
                file.old_path = clean_path(line.trim_start_matches("rename from "));
            } else if line.starts_with("rename to ") {
                file.new_path = clean_path(line.trim_start_matches("rename to "));
            } else if line.starts_with("copy from ") {
                file.status = "copied";
                file.old_path = clean_path(line.trim_start_matches("copy from "));
            } else if line.starts_with("copy to ") {
                file.new_path = clean_path(line.trim_start_matches("copy to "));
            } else if line.starts_with("Binary files") || line == "GIT binary patch" {
                file.binary = true;
            }
        }
    }

    state.flush_file();

    let mut diff = Diff::default();
    for file in &state.files {
        diff.add += file.add;
        diff.del += file.del;
    }
    diff.files = state.files;
    diff
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    const PATCH: &str = "\
diff --git a/note.md b/note.md
index 111..222 100644
--- a/note.md
+++ b/note.md
@@ -1,3 +1,4 @@
 # hi
-old
+new
+extra
 tail
";

    #[test]
    fn counts_and_numbers_lines() {
        let diff = parse(PATCH);
        assert_eq!(diff.files.len(), 1);
        assert_eq!(diff.add, 2);
        assert_eq!(diff.del, 1);
        let hunk = &diff.files[0].hunks[0];
        assert_eq!(hunk.old_start, 1);
        assert_eq!(hunk.lines.len(), 5);
        assert_eq!(hunk.lines[0].old, Some(1));
        assert_eq!(hunk.lines[0].new, Some(1));
        assert_eq!(hunk.lines[1].kind, "del");
        assert_eq!(hunk.lines[1].old, Some(2));
        assert_eq!(hunk.lines[1].new, None);
        assert_eq!(hunk.lines[2].kind, "add");
        assert_eq!(hunk.lines[2].new, Some(2));
        assert_eq!(hunk.lines[4].old, Some(3));
        assert_eq!(hunk.lines[4].new, Some(4));
    }

    #[test]
    fn detects_new_and_deleted_files() {
        let patch = "\
diff --git a/fresh.md b/fresh.md
new file mode 100644
--- /dev/null
+++ b/fresh.md
@@ -0,0 +1,2 @@
+a
+b
";
        let diff = parse(patch);
        assert_eq!(diff.files[0].status, "added");
        assert_eq!(diff.files[0].new_path, "fresh.md");
        assert_eq!(diff.add, 2);
    }

    #[test]
    fn survives_binary_and_rename() {
        let patch = "\
diff --git a/old.md b/new.md
similarity index 100%
rename from old.md
rename to new.md
";
        let diff = parse(patch);
        assert_eq!(diff.files[0].status, "renamed");
        assert_eq!(diff.files[0].old_path, "old.md");
        assert_eq!(diff.files[0].new_path, "new.md");
        assert!(diff.files[0].hunks.is_empty());
    }

    #[test]
    fn keeps_paths_with_spaces() {
        let patch = "\
diff --git a/my notes/x y.md b/my notes/x y.md
--- a/my notes/x y.md
+++ b/my notes/x y.md
@@ -1 +1 @@
-a
+b
";
        let diff = parse(patch);
        assert_eq!(diff.files[0].new_path, "my notes/x y.md");
    }

    #[test]
    fn ignores_no_newline_marker() {
        let patch = "\
diff --git a/a.md b/a.md
--- a/a.md
+++ b/a.md
@@ -1 +1 @@
-a
\\ No newline at end of file
+b
";
        let diff = parse(patch);
        assert_eq!(diff.files[0].hunks[0].lines.len(), 2);
    }
}
