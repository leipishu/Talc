//! 自绘标题栏的窗口拖动。
//!
//! GPUI 的 `Window::start_window_move()` 在 Windows 平台是空实现（它只服务 Linux/macOS），
//! 所以这里直接发 `WM_NCLBUTTONDOWN + HTCAPTION`，让系统接管拖动。

use gpui_kit::Window;
use raw_window_handle::RawWindowHandle;

#[cfg(windows)]
#[allow(unsafe_code)]
pub fn start_drag(window: &Window) {
    const WM_NCLBUTTONDOWN: u32 = 0x00A1;
    const HTCAPTION: usize = 2;

    let Ok(handle) = raw_window_handle::HasWindowHandle::window_handle(window) else {
        return;
    };
    let RawWindowHandle::Win32(win32) = handle.as_raw() else {
        return;
    };
    let hwnd = win32.hwnd.get() as *mut core::ffi::c_void;

    unsafe {
        windows_sys::Win32::UI::Input::KeyboardAndMouse::ReleaseCapture();
        windows_sys::Win32::UI::WindowsAndMessaging::SendMessageW(
            hwnd,
            WM_NCLBUTTONDOWN,
            HTCAPTION,
            0,
        );
    }
}

#[cfg(not(windows))]
pub fn start_drag(window: &Window) {
    window.start_window_move();
}
