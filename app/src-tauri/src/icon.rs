//! The icon of the window, in the taskbar and with Alt+Tab.
//!
//! Tauri takes only the biggest picture of the .ico, and Windows then makes it smaller. The small sizes in the .ico are drawn for
//! exactly that, so this asks Windows for the right ones out of the .exe.

use tauri::Window;
use windows::core::PCWSTR;
use windows::Win32::Foundation::{LPARAM, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::WindowsAndMessaging::{LoadImageW, SendMessageW, ICON_BIG, ICON_SMALL, IMAGE_ICON, LR_SHARED, WM_SETICON};

/// The number tauri-build gives the icon in the .exe.
const IN_EXE: PCWSTR = PCWSTR(32512 as *const u16);

/// `scale` is the one of the screen the window is on. When anything goes wrong, Tauri's icon simply stays.
pub fn set(window: &Window, scale: f64) {
    let Ok(handle) = window.hwnd() else { return };
    for (which, size) in [(ICON_SMALL, 16.0), (ICON_BIG, 32.0)] {
        let pixels = (size * scale).round() as i32;
        // SAFETY: the window is alive during this call, and a shared icon stays loaded as long as the program runs.
        unsafe {
            let Ok(program) = GetModuleHandleW(None) else { return };
            let Ok(icon) = LoadImageW(Some(program.into()), IN_EXE, IMAGE_ICON, pixels, pixels, LR_SHARED) else { return };
            SendMessageW(handle, WM_SETICON, Some(WPARAM(which as usize)), Some(LPARAM(icon.0 as isize)));
        }
    }
}
