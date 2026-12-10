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
