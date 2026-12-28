//! The fonts of this PC, and the font file someone chose.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use tauri::ipc::{InvokeBody, Request, Response};
use tauri::State;
use windows::core::{w, Interface, BOOL};
use windows::Win32::Graphics::DirectWrite::{
    DWriteCreateFactory, IDWriteFactory, IDWriteFont, IDWriteFontFace5, IDWriteLocalizedStrings, DWRITE_FACTORY_TYPE_SHARED, DWRITE_FONT_SIMULATIONS_NONE,
    DWRITE_INFORMATIONAL_STRING_WIN32_FAMILY_NAMES,
};

use crate::data::{Reply, Store};

/// What the app writes most. A font without these is for symbols or icons.
const NEEDED: &str = "0123456789ABDEFLMRUabcdefghijklmnopqrstuvwxyz'.,";
/// So that going back to a backup usually still finds its font.
const KEPT: usize = 3;

/// The English name, which is the one that works in every language of Windows.
fn name_in(names: &IDWriteLocalizedStrings) -> windows::core::Result<String> {
    let (mut index, mut exists) = (0, BOOL::default());
    unsafe {
        names.FindLocaleName(w!("en-us"), &mut index, &mut exists)?;
        let index = if exists.as_bool() { index } else { 0 };
        let mut text = vec![0; names.GetStringLength(index)? as usize + 1];
        names.GetString(index, &mut text)?;
        Ok(String::from_utf16_lossy(&text[..text.len() - 1]))
    }
}

fn can_write(font: &IDWriteFont) -> bool {
    unsafe { !font.IsSymbolFont().as_bool() && NEEDED.chars().all(|c| font.HasCharacter(c as u32).is_ok_and(|has| has.as_bool())) }
}

/// Some fonts of a family also have a name of their own, like Arial Black. The countless steps of a variable font don't count.
fn own_name(font: &IDWriteFont) -> Option<String> {
    unsafe {
        if font.CreateFontFace().ok()?.cast::<IDWriteFontFace5>().is_ok_and(|face| face.HasVariations().as_bool()) {
            return None;
        }
        let (mut names, mut exists) = (None, BOOL::default());
        font.GetInformationalStrings(DWRITE_INFORMATIONAL_STRING_WIN32_FAMILY_NAMES, &mut names, &mut exists).ok()?;
        name_in(&names?).ok()
    }
}

fn installed() -> windows::core::Result<Vec<String>> {
    // By the name in small letters, so the list has the order people expect and nothing twice.
    let mut found = BTreeMap::new();
    let mut add = |name: String| {
        if !name.is_empty() {
            found.insert(name.to_lowercase(), name);
        }
    };
    unsafe {
        let factory: IDWriteFactory = DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED)?;
        let mut all = None;
        factory.GetSystemFontCollection(&mut all, true)?;
        let Some(all) = all else { return Ok(Vec::new()) };
        for i in 0..all.GetFontFamilyCount() {
            // One damaged font must not hide the others.
            let Ok(family) = all.GetFontFamily(i) else { continue };
            let fonts: Vec<IDWriteFont> = (0..family.GetFontCount()).filter_map(|n| family.GetFont(n).ok()).filter(|f| f.GetSimulations() == DWRITE_FONT_SIMULATIONS_NONE && can_write(f)).collect();
            if fonts.is_empty() {
                continue;
            }
            if let Ok(name) = family.GetFamilyNames().and_then(|names| name_in(&names)) {
                add(name);
            }
            fonts.iter().filter_map(own_name).for_each(&mut add);
        }
    }
    Ok(found.into_values().collect())
}

#[tauri::command(async)]
pub fn list_fonts() -> Reply<Vec<String>> {
    installed().map_err(|e| e.message())
}

/// The id is made from what is in the file, and it becomes a file name, so nothing else gets through.
fn path_of(store: &Store, id: &str) -> Reply<PathBuf> {
    if id.len() != 32 || !id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) {
        return Err("This is not a saved font.".into());
    }
    Ok(store.folder.join("fonts").join(id))
}

fn remove_old(folder: &Path, new: &Path) {
    let mut all: Vec<_> = fs::read_dir(folder).into_iter().flatten().flatten().filter(|f| f.path() != new).collect();
    all.sort_by_key(|f| std::cmp::Reverse(f.metadata().and_then(|m| m.modified()).ok()));
    for file in all.into_iter().skip(KEPT - 1) {
        let _ = fs::remove_file(file.path());
    }
}

#[tauri::command(async)]
pub fn save_font(store: State<Store>, request: Request) -> Reply<()> {
    let id = request.headers().get("id").and_then(|v| v.to_str().ok()).unwrap_or_default();
    let path = path_of(&store, id)?;
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("The font did not arrive.".into());
    };
    let folder = store.folder.join("fonts");
    fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    crate::data::replace_file(&path, bytes).map_err(|e| e.to_string())?;
    remove_old(&folder, &path);
    Ok(())
}

/// Empty when it is gone.
#[tauri::command(async)]
pub fn read_font(store: State<Store>, id: String) -> Reply<Response> {
    Ok(Response::new(fs::read(path_of(&store, &id)?).unwrap_or_default()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_list_has_fonts_to_write_with_and_no_symbols() {
        let all = installed().unwrap();
        for name in ["Arial", "Arial Black", "Courier New", "Segoe UI", "Times New Roman"] {
            assert!(all.iter().any(|f| f == name), "{name} is missing");
        }
        for name in ["Wingdings", "Webdings", "Symbol", "Marlett", "Segoe MDL2 Assets"] {
            assert!(all.iter().all(|f| f != name), "{name} is there");
        }
        let small: Vec<_> = all.iter().map(|n| n.to_lowercase()).collect();
        assert!(small.windows(2).all(|two| two[0] < two[1]));
    }

    #[test]
    fn only_ids_become_file_names() {
        let folder = std::env::temp_dir().join(format!("cubeforge-fonts-{}", std::process::id()));
        let store = Store::new(&folder);
        for bad in ["", "..", "../settings.json", "C:\\x", "ABCDEF0123456789ABCDEF0123456789", "0123"] {
            assert!(path_of(&store, bad).is_err(), "{bad}");
        }
        fs::create_dir_all(folder.join("fonts")).unwrap();
        for n in 0..6 {
            let path = path_of(&store, &format!("{n:032x}")).unwrap();
            fs::write(&path, b"x").unwrap();
            std::thread::sleep(std::time::Duration::from_millis(15));
            remove_old(&folder.join("fonts"), &path);
        }
        let mut left: Vec<_> = fs::read_dir(folder.join("fonts")).unwrap().map(|f| f.unwrap().file_name().into_string().unwrap()).collect();
        left.sort();
        assert_eq!(left, (3..6).map(|n| format!("{n:032x}")).collect::<Vec<_>>());
        fs::remove_dir_all(folder).unwrap();
    }
}
