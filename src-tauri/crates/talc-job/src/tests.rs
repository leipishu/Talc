use super::*;

#[test]
fn reads_git_progress() {
    assert_eq!(percent_of("Receiving objects:  42% (12/28)"), Some(42));
    assert_eq!(percent_of("Resolving deltas: 100% (3/3), done."), Some(100));
    assert_eq!(percent_of("Cloning into 'x'..."), None);
    assert_eq!(percent_of("no percentage here"), None);
}

#[test]
fn clamps_over_a_hundred() {
    assert_eq!(percent_of("weird 140%"), Some(100));
}

#[test]
fn splits_carriage_return_progress() {
    // git 用 \r 刷新同一行：一段里可能有多个百分比
    let text =
        "Receiving objects:  10%\rReceiving objects:  55%\rReceiving objects: 100% (9/9), done.\n";
    let parts: Vec<&str> = segments(text).collect();
    assert_eq!(parts.len(), 3);
    assert_eq!(percent_of(parts[0]), Some(10));
    assert_eq!(percent_of(parts[1]), Some(55));
    assert_eq!(percent_of(parts[2]), Some(100));
}

#[test]
fn keeps_plain_lines_too() {
    let text = "Cloning into 'x'...\nremote: Enumerating objects\n";
    let parts: Vec<&str> = segments(text).collect();
    assert_eq!(
        parts,
        vec!["Cloning into 'x'...", "remote: Enumerating objects"]
    );
}
