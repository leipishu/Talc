//! 由 tools/icons-to-svg.mjs 生成：把 src/ui/icons.tsx 的图标编译进可执行文件。

#[allow(dead_code)]
pub const ICON_DIR: &str = "icons";

pub static ICONS: &[(&str, &[u8])] = &[
    ("IconNote", include_bytes!("../assets/icons/IconNote.svg")),
    ("IconGlobe", include_bytes!("../assets/icons/IconGlobe.svg")),
    ("IconPen", include_bytes!("../assets/icons/IconPen.svg")),
    (
        "IconSearch",
        include_bytes!("../assets/icons/IconSearch.svg"),
    ),
    ("IconList", include_bytes!("../assets/icons/IconList.svg")),
    ("IconLinks", include_bytes!("../assets/icons/IconLinks.svg")),
    ("IconGraph", include_bytes!("../assets/icons/IconGraph.svg")),
    ("IconTag", include_bytes!("../assets/icons/IconTag.svg")),
    (
        "IconBookmark",
        include_bytes!("../assets/icons/IconBookmark.svg"),
    ),
    ("IconPlus", include_bytes!("../assets/icons/IconPlus.svg")),
    (
        "IconFolder",
        include_bytes!("../assets/icons/IconFolder.svg"),
    ),
    (
        "IconFolderPlus",
        include_bytes!("../assets/icons/IconFolderPlus.svg"),
    ),
    ("IconTrash", include_bytes!("../assets/icons/IconTrash.svg")),
    ("IconSave", include_bytes!("../assets/icons/IconSave.svg")),
    ("IconGit", include_bytes!("../assets/icons/IconGit.svg")),
    ("IconSun", include_bytes!("../assets/icons/IconSun.svg")),
    ("IconMoon", include_bytes!("../assets/icons/IconMoon.svg")),
    (
        "IconBranch",
        include_bytes!("../assets/icons/IconBranch.svg"),
    ),
    (
        "IconRefresh",
        include_bytes!("../assets/icons/IconRefresh.svg"),
    ),
    (
        "IconChevron",
        include_bytes!("../assets/icons/IconChevron.svg"),
    ),
    (
        "IconChevronDown",
        include_bytes!("../assets/icons/IconChevronDown.svg"),
    ),
    (
        "IconSidebarToggle",
        include_bytes!("../assets/icons/IconSidebarToggle.svg"),
    ),
    ("IconX", include_bytes!("../assets/icons/IconX.svg")),
    (
        "IconSplitRight",
        include_bytes!("../assets/icons/IconSplitRight.svg"),
    ),
    (
        "IconSplitDown",
        include_bytes!("../assets/icons/IconSplitDown.svg"),
    ),
    ("IconMinus", include_bytes!("../assets/icons/IconMinus.svg")),
    (
        "IconSquare",
        include_bytes!("../assets/icons/IconSquare.svg"),
    ),
    (
        "IconCommand",
        include_bytes!("../assets/icons/IconCommand.svg"),
    ),
    ("IconCheck", include_bytes!("../assets/icons/IconCheck.svg")),
    (
        "IconSidebar",
        include_bytes!("../assets/icons/IconSidebar.svg"),
    ),
    (
        "IconCalendar",
        include_bytes!("../assets/icons/IconCalendar.svg"),
    ),
    ("IconHome", include_bytes!("../assets/icons/IconHome.svg")),
    ("IconQuote", include_bytes!("../assets/icons/IconQuote.svg")),
    (
        "IconListUl",
        include_bytes!("../assets/icons/IconListUl.svg"),
    ),
    (
        "IconListOl",
        include_bytes!("../assets/icons/IconListOl.svg"),
    ),
    ("IconTask", include_bytes!("../assets/icons/IconTask.svg")),
    ("IconCode", include_bytes!("../assets/icons/IconCode.svg")),
    ("IconTable", include_bytes!("../assets/icons/IconTable.svg")),
    ("IconRule", include_bytes!("../assets/icons/IconRule.svg")),
    ("IconFocus", include_bytes!("../assets/icons/IconFocus.svg")),
    ("IconGear", include_bytes!("../assets/icons/IconGear.svg")),
];
