//! 起外部进程的统一入口。
//!
//! 应用是 GUI 子系统，自己没有控制台；从它直接 `Command::new("npm")` 起一个控制台
//! 程序，Windows 会给子进程**新开一个黑色终端窗口**——内容为空，因为输出全被管道
//! 接走了。`CREATE_NO_WINDOW` 正是为这种情况准备的：子进程照常跑、照常写管道，
//! 只是不分配控制台。
//!
//! 所有要跑控制台程序的地方（git / npm / cmd / taskkill）都该走这里，
//! 别再各自写一遍 `creation_flags`。

use std::ffi::OsStr;
use std::process::Command;

/// 不给子进程创建控制台窗口。
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub fn command(program: impl AsRef<OsStr>) -> Command {
    // 两个分支各自构造，而不是构造完再按平台改：非 Windows 上 `mut` 没有用处，
    // 而 workspace 把 `unused_mut` 当错误。
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let mut command = Command::new(program);
        command.creation_flags(CREATE_NO_WINDOW);
        command
    }
    #[cfg(not(windows))]
    {
        Command::new(program)
    }
}
