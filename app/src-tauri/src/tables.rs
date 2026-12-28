//! The two tables of the Cross page. They come with the app, in "tables" next to the program.
//! When those are damaged, TypeScript builds new ones, and they are kept with the saved data.
//! Nothing is ever written next to the program.

use std::fs::{self, File, OpenOptions};
use std::io::{Error, ErrorKind, Read, Seek, SeekFrom, Write};

use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager, State};

use crate::data::{Reply, Store};

const FOLDER: &str = "tables";

fn file_name(name: &str) -> std::io::Result<String> {
    if matches!(name, "cross" | "xcross") {
        Ok(format!("{name}.tbl"))
    } else {
        Err(Error::new(ErrorKind::InvalidInput, format!("There is no table called \"{name}\"")))
    }
}

/// Tables go back and forth in pieces, because a big one in one go stops the window for a moment.
const PIECE: u64 = 1 << 20;

/// The piece that starts at `at`. After the end it is empty.
#[tauri::command(async)]
pub fn read_table(app: AppHandle, store: State<Store>, place: &str, name: &str, at: u64) -> Reply<Response> {
    let folder = match place {
        "program" => app.path().resource_dir().map_err(|e| e.to_string())?,
        _ => store.folder.clone(),
    };
    let read = || -> std::io::Result<Vec<u8>> {
        let mut file = File::open(folder.join(FOLDER).join(file_name(name)?))?;
        file.seek(SeekFrom::Start(at))?;
        let mut piece = Vec::with_capacity(PIECE as usize);
        file.take(PIECE).read_to_end(&mut piece)?;
        Ok(piece)
    };
    read().map(Response::new).map_err(|e| e.to_string())
}

/// Adds a piece. The table only counts once the last one is in, so half a table never looks like a whole one.
#[tauri::command(async)]
pub fn write_table(store: State<Store>, request: Request) -> Reply<()> {
    let header = |name: &str| request.headers().get(name).and_then(|n| n.to_str().ok()).unwrap_or_default();
    let InvokeBody::Raw(piece) = request.body() else {
        return Err("A table has to be sent as bytes".into());
    };
    let write = || -> std::io::Result<()> {
        let folder = store.folder.join(FOLDER);
        fs::create_dir_all(&folder)?;
        let path = folder.join(file_name(header("name"))?);
        let unfinished = path.with_extension("new");
        let is_first = header("piece") == "first";
        let mut file = OpenOptions::new().create(true).write(true).append(!is_first).truncate(is_first).open(&unfinished)?;
        file.write_all(piece)?;
        if header("last") == "yes" {
            file.sync_all()?;
            drop(file);
            fs::rename(unfinished, path)?;
        }
        Ok(())
    };
    write().map_err(|e| e.to_string())
}
