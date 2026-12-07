#![allow(clippy::unwrap_used)]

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
