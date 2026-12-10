//! `.md` 文件关联。
//!
//! Windows 的“默认程序”其实有两层，能写和不能写的界限很清楚：
//!
//! 1. `HKCU\Software\Classes` —— ProgID、扩展名映射、“打开方式”列表。任何
//!    程序都能写，这里也就是本模块的全部动作范围。
//! 2. `Explorer\FileExts\.md\UserChoice` —— 真正决定双击行为的键，带哈希，
//!    只有用户在“默认应用”里点过才会变。程序硬写会被系统判为篡改并回退。
//!
//! 所以能做的上限是：把 ProgID 与“打开方式”注册齐，并在**没有** UserChoice
//! 时把扩展名指过来（这时系统确实按 Classes 走）；已经存在 UserChoice 时只能
//! 引导用户去系统设置确认一次。任何“静默抢默认”的说法都是假的。
//!
//! 注册表布局与安装器（`windows/installer-hooks.nsh`）必须保持一致：两边写的
//! 是同一批键，卸载时才清得干净。

use std::path::Path;

use serde::Serialize;
use ts_rs::TS;

/// 扩展名清单。与 `tauri.conf.json` 的 `fileAssociations` 同源，改一处要改两处。
pub const EXTENSIONS: [&str; 2] = ["md", "markdown"];

/// ProgID：安装器与运行时都写这一个名字，别处引用也用它。
pub const PROG_ID: &str = "Talc.Markdown";

/// 关联状态。前端只读它决定显示勾还是按钮，不自己猜注册表。
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../../../src/ipc/bindings/")]
pub struct Association {
    /// 当前平台是否支持程序内注册（目前只有 Windows）。
    pub supported: bool,
    /// ProgID 是否已注册：注册过就说明“打开方式”里有 Talc。
    pub registered: bool,
    /// `.md` 当前是否真的由 Talc 打开。
    pub is_default: bool,
}

impl Association {
    /// 平台不支持时的空状态。非 Windows 的 `status` 直接用它，
    /// 公开出来也方便前端在浏览器预览里构造同样的形状。
    pub fn unsupported() -> Self {
        Self {
            supported: false,
            registered: false,
            is_default: false,
        }
    }
}

/// 读当前状态。读不到一律当作“没注册”，不要让设置页因为一个权限错误就崩。
pub fn status() -> Association {
    #[cfg(windows)]
    {
        windows::status()
    }
    #[cfg(not(windows))]
    {
        Association::unsupported()
    }
}

/// 注册（或刷新）关联：`exe` 是当前可执行文件，`icon` 是文件类型图标。
///
/// 幂等：重复调用只是把路径重写一遍，用户换图标风格走的就是这条路。
pub fn apply(exe: &Path, icon: &Path) -> talc_core::Result<()> {
    #[cfg(windows)]
    {
        windows::apply(exe, icon)
    }
    #[cfg(not(windows))]
    {
        let _ = (exe, icon);
        Err(talc_core::AppError::new(
            talc_core::codes::ASSOC_UNSUPPORTED,
            "file association is only implemented for windows",
        ))
    }
}

/// 把系统“默认应用”页拉到前台。Windows 10 起这是改默认程序的唯一正路。
pub fn open_default_apps() -> talc_core::Result<()> {
    #[cfg(windows)]
    {
        windows::open_default_apps()
    }
    #[cfg(not(windows))]
    {
        Err(talc_core::AppError::new(
            talc_core::codes::ASSOC_UNSUPPORTED,
            "no default-apps page on this platform",
        ))
    }
}

#[cfg(windows)]
mod windows {
    use std::path::Path;

    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    use super::{Association, EXTENSIONS, PROG_ID};
    use talc_core::{codes, AppError};

    const CLASSES: &str = "Software\\Classes";
    const USER_CHOICE: &str =
        "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.md\\UserChoice";
    const CAPABILITIES: &str = "Software\\Talc\\Capabilities";

    fn fail(error: std::io::Error, what: &str) -> AppError {
        AppError::new(codes::ASSOC_FAILED, format!("{what}: {error}"))
    }

    fn read_string(path: &str, name: &str) -> String {
        RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey(path)
            .and_then(|key| key.get_value::<String, _>(name))
            .unwrap_or_default()
    }

    pub fn status() -> Association {
        let command = read_string(&format!("{CLASSES}\\{PROG_ID}\\shell\\open\\command"), "");
        let choice = read_string(USER_CHOICE, "ProgId");
        // 没有 UserChoice 时系统按扩展名的默认值走，那才是我们说了算的情况
        let class_default = read_string(&format!("{CLASSES}\\.md"), "");
        Association {
            supported: true,
            registered: !command.is_empty(),
            is_default: if choice.is_empty() {
                class_default == PROG_ID
            } else {
                choice == PROG_ID
            },
        }
    }

    pub fn apply(exe: &Path, icon: &Path) -> talc_core::Result<()> {
        let classes = RegKey::predef(HKEY_CURRENT_USER)
            .create_subkey(CLASSES)
            .map_err(|error| fail(error, "open classes"))?
            .0;

        let prog_id = classes
            .create_subkey(PROG_ID)
            .map_err(|error| fail(error, "create progid"))?
            .0;
        prog_id
            .set_value("", &"Markdown 文档")
            .map_err(|error| fail(error, "progid name"))?;
        prog_id
            .create_subkey("DefaultIcon")
            .map_err(|error| fail(error, "default icon"))?
            .0
            .set_value("", &format!("{},0", icon.display()))
            .map_err(|error| fail(error, "icon path"))?;
        prog_id
            .create_subkey("shell\\open")
            .map_err(|error| fail(error, "open verb"))?
            .0
            .set_value("", &"使用 Talc 打开")
            .map_err(|error| fail(error, "verb label"))?;
        prog_id
            .create_subkey("shell\\open\\command")
            .map_err(|error| fail(error, "open command"))?
            .0
            .set_value("", &format!("\"{}\" \"%1\"", exe.display()))
            .map_err(|error| fail(error, "command line"))?;

        for ext in EXTENSIONS {
            let key = classes
                .create_subkey(format!(".{ext}"))
                .map_err(|error| fail(error, "extension key"))?
                .0;
            key.set_value("", &PROG_ID)
                .map_err(|error| fail(error, "extension default"))?;
            key.create_subkey("OpenWithProgids")
                .map_err(|error| fail(error, "open with"))?
                .0
                .set_value(PROG_ID, &"")
                .map_err(|error| fail(error, "open with progid"))?;
        }

        // 注册到“默认应用”列表：用户在系统设置里也能看到 Talc，而不是只能靠
        // 右键“打开方式”碰运气。
        let root = RegKey::predef(HKEY_CURRENT_USER);
        let caps = root
            .create_subkey(CAPABILITIES)
            .map_err(|error| fail(error, "capabilities"))?
            .0;
        caps.set_value("ApplicationName", &"Talc")
            .map_err(|error| fail(error, "app name"))?;
        caps.set_value("ApplicationDescription", &"Markdown 写作工作台")
            .map_err(|error| fail(error, "app description"))?;
        let files = caps
            .create_subkey("FileAssociations")
            .map_err(|error| fail(error, "file associations"))?;
        for ext in EXTENSIONS {
            files
                .0
                .set_value(format!(".{ext}"), &PROG_ID)
                .map_err(|error| fail(error, "capability ext"))?;
        }
        root.create_subkey("Software\\RegisteredApplications")
            .map_err(|error| fail(error, "registered apps"))?
            .0
            .set_value("Talc", &CAPABILITIES)
            .map_err(|error| fail(error, "registered app"))?;

        refresh_shell();
        Ok(())
    }

    /// 让资源管理器重读图标缓存。没有它，注册表已经改了、图标却还是旧的。
    /// 只起一个系统自带的刷新进程，不碰任何会触发 unsafe 的 Shell API。
    fn refresh_shell() {
        let _ = talc_core::process::command("ie4uinit.exe")
            .arg("-show")
            .spawn();
    }

    pub fn open_default_apps() -> talc_core::Result<()> {
        // `start` 是唯一能打开 `ms-settings:` 的入口；`open_external` 的白名单
        // 只放 http/https/mailto，不要为了这一件事去放宽它。
        talc_core::process::command("cmd")
            .args(["/C", "start", "", "ms-settings:defaultapps"])
            .spawn()
            .map_err(|error| fail(error, "open default apps"))?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unsupported_platform_reports_nothing_registered() {
        // 非 Windows 上状态必须自洽：不支持 → 不可能已注册
        let state = Association::unsupported();
        assert!(!state.supported);
        assert!(!state.registered);
        assert!(!state.is_default);
    }

    #[test]
    fn prog_id_is_dotted_and_stable() {
        // 安装器里写的是同一个字面量，改名字必须两边一起改
        assert_eq!(PROG_ID, "Talc.Markdown");
        assert!(EXTENSIONS.contains(&"md"));
    }
}
