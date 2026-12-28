//! Only one CubeForge at a time for the same data. Opening it again brings the open window to the front.

use std::path::Path;
use std::process::exit;
use std::thread;
use std::time::Duration;

use tauri::{AppHandle, Manager};
use windows::core::{w, HSTRING, PCWSTR};
use windows::Win32::Foundation::{HANDLE, WAIT_ABANDONED_0, WAIT_OBJECT_0};
use windows::Win32::System::Threading::{CreateEventW, CreateMutexW, SetEvent, WaitForMultipleObjects, WaitForSingleObject, INFINITE};
use windows::Win32::UI::WindowsAndMessaging::{AllowSetForegroundWindow, MessageBoxW, ASFW_ANY, MB_ICONINFORMATION};

use crate::window::Closing;

/// How long to wait for the other one, in ms. When it is just closing, it may still have something to save.
const PATIENCE: u32 = 10_000;
/// How often to ring meanwhile. Two copies that ring at the same moment sound like one, and only one of them gets an answer.
const AGAIN: u32 = 250;

/// Belongs to one data folder, for every user and Windows session, so copies with other data (for testing) don't count.
struct Names {
    open: HSTRING,
    show: HSTRING,
    shown: HSTRING,
}

impl Names {
    fn of(folder: &Path) -> Self {
        let path = std::path::absolute(folder).unwrap_or_else(|_| folder.to_path_buf()).to_string_lossy().to_lowercase();
        // FNV-1a, because it has to be the same in every version of the app.
        let hash = path.trim_end_matches('\\').bytes().fold(0xcbf2_9ce4_8422_2325_u64, |h, b| (h ^ u64::from(b)).wrapping_mul(0x100_0000_01b3));
        let name = |what: &str| HSTRING::from(format!("Global\\CubeForge-{hash:016x}-{what}"));
        Self { open: name("open"), show: name("show"), shown: name("shown") }
    }
}

/// The two halves of "come to the front, please".
#[derive(Clone, Copy)]
struct Bell {
    show: isize,
    shown: isize,
}

/// Returns when this is the only one. Otherwise it shows the open one and ends the program.
pub fn enter(app: &AppHandle, folder: &Path) {
    let names = Names::of(folder);
    // SAFETY: plain calls with names that live long enough. The handles stay open until the program ends, which frees them.
    let bell = unsafe {
        let Ok(open) = CreateMutexW(None, false, &names.open) else { not_answering() };
        let (Ok(show), Ok(shown)) = (event(&names.show), event(&names.shown)) else { not_answering() };
        let is_mine = |result| result == WAIT_OBJECT_0 || result == WAIT_ABANDONED_0;
        if !is_mine(WaitForSingleObject(open, 0)) {
            // Only the program you just started may give this away.
            let _ = AllowSetForegroundWindow(ASFW_ANY);
            let mut is_free = false;
            for _ in 0..PATIENCE / AGAIN {
                let _ = SetEvent(show);
                let first = WaitForMultipleObjects(&[open, shown], false, AGAIN);
                if first.0 == WAIT_OBJECT_0.0 + 1 {
                    exit(0);
                }
                is_free = is_mine(first);
                if is_free {
                    break;
                }
            }
            if !is_free {
                not_answering();
            }
            // It was closing, and now it's gone. Nobody is left who should come to the front.
            WaitForSingleObject(show, 0);
        }
        Bell { show: show.0 as isize, shown: shown.0 as isize }
    };
    let app = app.clone();
    thread::spawn(move || listen(&app, bell));
}

unsafe fn event(name: &HSTRING) -> windows::core::Result<HANDLE> {
    CreateEventW(None, false, false, PCWSTR(name.as_ptr()))
}

fn listen(app: &AppHandle, bell: Bell) {
    let (show, shown) = (HANDLE(bell.show as _), HANDLE(bell.shown as _));
    // SAFETY: both handles stay open until the program ends.
    while unsafe { WaitForSingleObject(show, INFINITE) } == WAIT_OBJECT_0 {
        // A window that is closing doesn't answer. Then the new one waits until it's gone, and opens.
        thread::sleep(Duration::from_millis(60));
        if app.state::<Closing>().has_begun() {
            continue;
        }
        let Some(window) = app.get_webview_window("main") else { continue };
        let _ = window.unminimize();
        let _ = window.show();
        if window.set_focus().is_ok() {
            let _ = unsafe { SetEvent(shown) };
        }
    }
}

fn not_answering() -> ! {
    let text = w!("CubeForge is already open, but it doesn't answer. Maybe another Windows user has it open. Close it there first.");
    // SAFETY: both texts are part of the program.
    unsafe { MessageBoxW(None, text, w!("CubeForge"), MB_ICONINFORMATION) };
    exit(1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_same_folder_always_has_the_same_name() {
        let name = |p: &str| Names::of(Path::new(p)).open;
        assert_eq!(name(r"C:\Users\A\Data"), name(r"c:\users\a\data\"));
        assert_ne!(name(r"C:\Users\A\Data"), name(r"C:\Users\B\Data"));
        // Other versions of the app must find this one too, so this may never change.
        assert_eq!(name(r"C:\x").to_string(), "Global\\CubeForge-7f89e591ebb8e85c-open");
    }
}
