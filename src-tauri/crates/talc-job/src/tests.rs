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

#[test]
fn phases_map_into_one_overall_bar() {
    // 数对象只占 0–6，不会在 100% 时把整条进度顶满
    let counting = progress_of("remote: Counting objects: 100% (12/12)").unwrap();
    assert_eq!(counting.percent, 6);

    // 传输是主体：12–95
    let half = progress_of("Receiving objects:  50% (5/10), 1.20 MiB | 300.00 KiB/s").unwrap();
    assert_eq!(half.percent, 53);
    assert_eq!(half.detail.as_deref(), Some("1.20 MiB"));

    let done = progress_of("Receiving objects: 100% (10/10), 2.40 MiB | 1.20 MiB/s").unwrap();
    assert_eq!(done.percent, 95);

    let deltas = progress_of("Resolving deltas:  50% (3/6)").unwrap();
    assert_eq!(deltas.percent, 97);
}

#[test]
fn ignores_lines_without_a_known_phase() {
    assert!(progress_of("Cloning into 'x'...").is_none());
    assert!(progress_of("remote: Total 10 (delta 0)").is_none());
}
