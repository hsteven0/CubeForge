//! Files for other programs and backup files, and opening things outside the app.

use std::fs::{self, File};
use std::io::{self, Write};
use std::os::windows::ffi::OsStringExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use std::thread;

use serde::Serialize;
use tauri::ipc::{InvokeBody, Request};
use tauri::{State, WebviewWindow};
use windows::core::{Result as WinResult, HRESULT, HSTRING, PCWSTR, PWSTR};
use windows::Win32::Foundation::{ERROR_CANCELLED, HWND};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED};
use windows::Win32::UI::Shell::Common::COMDLG_FILTERSPEC;
use windows::Win32::UI::Shell::{
    FOLDERID_Downloads, FileSaveDialog, IFileSaveDialog, IShellItem, SHCreateItemFromParsingName, SHGetKnownFolderItem, ShellExecuteW, FOS_FORCEFILESYSTEM,
    KF_FLAG_DEFAULT, SIGDN, SIGDN_FILESYSPATH, SIGDN_NORMALDISPLAY,
};
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

use crate::data::{Reply, Store};

const PROJECT: &str = "https://github.com/hsteven0/CubeForge";

/// In the data folder: the folder that was used last. Not a setting, because it means nothing on another computer.
const LAST_FOLDER: &str = "last-folder.txt";

/// The file that is being saved. It gets its real name at the very end, so until then an old one stays as it was.
struct Unfinished {
    path: PathBuf,
    beside: PathBuf,
    file: Option<File>,
}

impl Drop for Unfinished {
    fn drop(&mut self) {
        // Also after it got its real name. Then there is nothing left to remove.
        drop(self.file.take());
        let _ = fs::remove_file(&self.beside);
    }
}

#[derive(Default)]
pub struct Saving {
    now: Mutex<Option<Unfinished>>,
    /// The folders of the files saved so far. The page only knows their numbers, so it can't open anything else.
    folders: Mutex<Vec<PathBuf>>,
}

impl Saving {
    /// Nothing is left behind when the app closes in the middle.
    pub fn give_up(&self) {
        self.now.lock().unwrap_or_else(|e| e.into_inner()).take();
    }
}

#[derive(Serialize)]
pub struct Saved {
    name: String,
    folder: String,
    number: usize,
}

/// What Windows says, without its number, and in plain words where people can do something about it.
fn plain(error: io::Error) -> String {
    match error.raw_os_error() {
        Some(39 | 112) => "There isn't enough space on the disk.".into(),
        Some(5 | 32 | 33) => "The file is open in another program, or CubeForge isn't allowed to save there.".into(),
        Some(_) => error.to_string().split(" (os error").next().unwrap_or_default().to_owned(),
        None => error.to_string(),
    }
}

/// Never replaces a file: the second one becomes "name (2).csv".
fn free_name(folder: &Path, name: &str) -> PathBuf {
    let (stem, ending) = name.rsplit_once('.').unwrap_or((name, "txt"));
    let mut path = folder.join(name);
    let mut n = 2;
    while path.exists() {
        path = folder.join(format!("{stem} ({n}).{ending}"));
        n += 1;
    }
    path
}

fn name_of(item: &IShellItem, which: SIGDN) -> WinResult<PathBuf> {
    unsafe {
        let text: PWSTR = item.GetDisplayName(which)?;
        // Not every name of a file is proper Unicode.
        let path = std::ffi::OsString::from_wide(text.as_wide()).into();
        CoTaskMemFree(Some(text.as_ptr().cast()));
        Ok(path)
    }
}

/// Windows' own window for saving. None when it was cancelled. It starts in the folder that was used last, or in Downloads.
fn ask(owner: HWND, name: &str, kind: &str, last: Option<PathBuf>) -> WinResult<Option<PathBuf>> {
    let ending = name.rsplit_once('.').map_or("txt", |(_, e)| e);
    let (kind, pattern, ending) = (HSTRING::from(kind), HSTRING::from(format!("*.{ending}")), HSTRING::from(ending));
    unsafe {
        let dialog: IFileSaveDialog = CoCreateInstance(&FileSaveDialog, None, CLSCTX_INPROC_SERVER)?;
        let last = last.filter(|f| f.is_dir()).and_then(|f| SHCreateItemFromParsingName::<_, _, IShellItem>(&HSTRING::from(f.as_path()), None).ok());
        if let Some(folder) = last.or_else(|| SHGetKnownFolderItem(&FOLDERID_Downloads, KF_FLAG_DEFAULT, None).ok()) {
            dialog.SetFolder(&folder)?;
        }
        dialog.SetFileTypes(&[COMDLG_FILTERSPEC { pszName: PCWSTR(kind.as_ptr()), pszSpec: PCWSTR(pattern.as_ptr()) }])?;
        dialog.SetDefaultExtension(&ending)?;
        dialog.SetFileName(&HSTRING::from(name))?;
        dialog.SetOptions(dialog.GetOptions()? | FOS_FORCEFILESYSTEM)?;
        match dialog.Show(Some(owner)) {
            Err(e) if e.code() == HRESULT::from_win32(ERROR_CANCELLED.0) => return Ok(None),
            other => other?,
        }
        name_of(&dialog.GetResult()?, SIGDN_FILESYSPATH).map(Some)
    }
}

/// Such a window needs a thread of its own, set up the way windows like it.
fn on_window_thread<T: Send + 'static>(work: impl FnOnce() -> WinResult<T> + Send + 'static) -> Reply<T> {
    thread::spawn(move || {
        unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok() }?;
        let done = work();
        unsafe { CoUninitialize() };
        done
    })
    .join()
    .map_err(|_| "Windows could not show its window.".to_owned())?
    .map_err(|e| e.message())
}

/// Asks where to save, and returns false when that was cancelled. The file itself comes afterwards, with `write_file`.
#[tauri::command(async)]
pub fn choose_place(window: WebviewWindow, store: State<Store>, saving: State<Saving>, name: String, kind: String) -> Reply<bool> {
    if name.contains(['/', '\\', ':']) {
        return Err(format!("\"{name}\" is not a file name"));
    }
    let chosen = match std::env::var_os("CUBEFORGE_SAVE_TO").map(PathBuf::from) {
        // For tests, without anyone to click. A folder that isn't there is like Cancel.
        Some(folder) => folder.is_dir().then(|| free_name(&folder, &name)),
        None => {
            let owner = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
            let asked = name.clone();
            let memory = store.folder.join(LAST_FOLDER);
            let last = fs::read_to_string(&memory).ok().map(PathBuf::from);
            let chosen = on_window_thread(move || ask(HWND(owner as *mut _), &asked, &kind, last))?;
            if let Some(folder) = chosen.as_deref().and_then(Path::parent) {
                // Without it, the next one simply starts in Downloads.
                let _ = fs::write(memory, folder.to_string_lossy().as_bytes());
            }
            chosen
        }
    };
    let Some(mut path) = chosen else { return Ok(false) };
    // CubeForge itself only offers files with this ending when it's time to restore one.
    if name.ends_with(".cubeforge") && !path.extension().is_some_and(|e| e.eq_ignore_ascii_case("cubeforge")) {
        let folder = path.parent().unwrap_or(Path::new("")).to_path_buf();
        path = free_name(&folder, &format!("{}.cubeforge", path.file_name().unwrap_or_default().to_string_lossy()));
    }
    begin(&saving, path)?;
    Ok(true)
}

fn begin(saving: &Saving, path: PathBuf) -> Reply<()> {
    let folder = path.parent().ok_or("This is not a place for a file.")?;
    let beside = free_name(folder, &format!("{} is not finished.tmp", path.file_stem().unwrap_or_default().to_string_lossy()));
    let file = File::create_new(&beside).map_err(plain)?;
    *saving.now.lock().unwrap_or_else(|e| e.into_inner()) = Some(Unfinished { path, beside, file: Some(file) });
    Ok(())
}

/// The next piece of the file. With the last one it gets its real name, and then it counts as saved.
#[tauri::command(async)]
pub fn write_file(saving: State<Saving>, request: Request) -> Reply<Option<Saved>> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("The file did not arrive.".into());
    };
    let is_last = request.headers().get("last").is_some_and(|v| v == "yes");
    let Some(path) = write(&saving, bytes, is_last)? else { return Ok(None) };
    let folder = path.parent().unwrap_or(Path::new("")).to_path_buf();
    let shown = folder.clone();
    // The way File Explorer writes it, like "Local Disk (C:)".
    let folder_name = on_window_thread(move || unsafe { name_of(&SHCreateItemFromParsingName(&HSTRING::from(shown.as_path()), None)?, SIGDN_NORMALDISPLAY) })
        .unwrap_or_else(|_| folder.file_name().map_or_else(|| folder.clone(), PathBuf::from));
    let mut folders = saving.folders.lock().unwrap_or_else(|e| e.into_inner());
    folders.push(folder);
    Ok(Some(Saved { name: path.file_name().unwrap_or_default().to_string_lossy().into_owned(), folder: folder_name.to_string_lossy().into_owned(), number: folders.len() - 1 }))
}

fn write(saving: &Saving, bytes: &[u8], is_last: bool) -> Reply<Option<PathBuf>> {
    let mut now = saving.now.lock().unwrap_or_else(|e| e.into_inner());
    let Some(unfinished) = now.as_mut() else { return Err("Nothing is being saved.".into()) };
    let done = (|| {
        let file = unfinished.file.as_mut().ok_or(io::ErrorKind::NotFound)?;
        file.write_all(bytes)?;
        if !is_last {
            return Ok(None);
        }
        file.sync_all()?;
        drop(unfinished.file.take());
        fs::rename(&unfinished.beside, &unfinished.path)?;
        Ok(Some(unfinished.path.clone()))
    })();
    if is_last || done.is_err() {
        now.take();
    }
    done.map_err(plain)
}

/// What should go into the file can't be read after all.
#[tauri::command(async)]
pub fn give_up_file(saving: State<Saving>) {
    saving.give_up();
}

/// Opens the folder of a file that was saved since the app started.
#[tauri::command(async)]
pub fn open_folder(saving: State<Saving>, number: usize) -> Reply<()> {
    let folder = saving.folders.lock().unwrap_or_else(|e| e.into_inner()).get(number).cloned().ok_or("Nothing was saved there.")?;
    if !folder.is_dir() {
        return Err("This folder is no longer there.".into());
    }
    on_window_thread(move || unsafe {
        ShellExecuteW(None, windows::core::w!("open"), &HSTRING::from(folder.as_path()), None, None, SW_SHOWNORMAL);
        Ok(())
    })
}

#[tauri::command(async)]
pub fn open_project() -> Reply<()> {
    Command::new("explorer").arg(PROJECT).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> PathBuf {
        let folder = std::env::temp_dir().join(format!("cubeforge-files-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        fs::create_dir_all(&folder).unwrap();
        folder
    }
    fn names(folder: &Path) -> Vec<String> {
        let mut all: Vec<_> = fs::read_dir(folder).unwrap().map(|f| f.unwrap().file_name().into_string().unwrap()).collect();
        all.sort();
        all
    }

    #[test]
    fn an_old_file_stays_until_the_new_one_is_complete() {
        let (folder, saving) = (folder("old"), Saving::default());
        let path = folder.join("Läufe 🧊.csv");
        fs::write(&path, "old").unwrap();
        begin(&saving, path.clone()).unwrap();
        assert!(write(&saving, b"new, ", false).unwrap().is_none());
        assert_eq!(fs::read(&path).unwrap(), b"old");
        assert_eq!(names(&folder).len(), 2);
        assert_eq!(write(&saving, b"and all of it", true).unwrap().unwrap(), path);
        assert_eq!(fs::read(&path).unwrap(), b"new, and all of it");
        assert_eq!(names(&folder), ["Läufe 🧊.csv"]);
        assert!(write(&saving, b"more", true).is_err(), "it is finished");
    }

    #[test]
    fn giving_up_or_failing_leaves_nothing_behind() {
        let (folder, saving) = (folder("failed"), Saving::default());
        let path = folder.join("a.cubeforge");
        fs::write(&path, "old").unwrap();
        begin(&saving, path.clone()).unwrap();
        write(&saving, b"new", false).unwrap();
        saving.give_up();
        assert_eq!((names(&folder).len(), fs::read(&path).unwrap()), (1, b"old".to_vec()));
        // Open in another program, like Excel does it.
        let open = std::os::windows::fs::OpenOptionsExt::share_mode(fs::OpenOptions::new().read(true), 1).open(&path).unwrap();
        begin(&saving, path.clone()).unwrap();
        let problem = write(&saving, b"new", true).unwrap_err();
        assert!(problem.contains("open in another program"), "{problem}");
        drop(open);
        assert_eq!((names(&folder).len(), fs::read(&path).unwrap()), (1, b"old".to_vec()));
    }

    #[test]
    fn nothing_is_replaced_without_asking() {
        let folder = folder("free");
        for expected in ["a.csv", "a (2).csv", "a (3).csv"] {
            let path = free_name(&folder, "a.csv");
            assert_eq!(path.file_name().unwrap(), expected);
            fs::write(path, "x").unwrap();
        }
    }
}
