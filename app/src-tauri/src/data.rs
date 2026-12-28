//! Keeps everything in one folder: a SQLite file for records, a JSON file for settings, and backups.
//! It doesn't know what the records mean. TypeScript does, and shares that with the website.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::thread::JoinHandle;

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager, State};

use crate::window::Place;

pub const DATABASE: &str = "cubeforge.db";
pub const SETTINGS: &str = "settings.json";
/// The one setting that belongs to the window, not to TypeScript.
pub const WINDOW: &str = "window";

pub type Reply<T> = Result<T, String>;

pub struct Folders {
    pub data: PathBuf,
    pub web: PathBuf,
}

impl Folders {
    /// `CUBEFORGE_DATA` puts everything in another folder, for testing.
    pub fn find(app: &AppHandle) -> tauri::Result<Self> {
        if let Some(folder) = std::env::var_os("CUBEFORGE_DATA") {
            let data = PathBuf::from(folder);
            return Ok(Self { web: data.join("web"), data });
        }
        Ok(Self {
            data: app.path().data_dir()?.join("CubeForge"),
            web: app.path().local_data_dir()?.join("CubeForge").join("web"),
        })
    }
}

pub struct Store {
    pub folder: PathBuf,
    /// Opened on first use, so a problem can be shown in the window instead of stopping the app.
    database: Mutex<Option<Connection>>,
    pub settings: Mutex<Map<String, Value>>,
    /// Pieces of a long list of changes that isn't complete yet.
    pub waiting: Mutex<Vec<Change>>,
    /// Copies new recordings to the backups in the background.
    pub copying: Mutex<Option<JoinHandle<Reply<()>>>>,
}

#[derive(Serialize, Deserialize)]
pub struct Record {
    pub kind: String,
    pub id: String,
    pub value: Value,
}

/// Saves a record, or removes it when there is no value.
#[derive(Deserialize)]
pub struct Change {
    pub kind: String,
    pub id: String,
    pub value: Option<Value>,
}

#[derive(Serialize)]
pub struct Saved {
    pub records: Vec<Record>,
    pub settings: Map<String, Value>,
}

impl Store {
    pub fn new(folder: &Path) -> Self {
        let path = folder.join(SETTINGS);
        let settings = match fs::read(&path) {
            Ok(bytes) => serde_json::from_slice(&bytes).unwrap_or_else(|_| {
                // Start with the defaults, but keep the damaged file so nothing is lost for good.
                let _ = fs::rename(&path, folder.join("settings.damaged.json"));
                Map::new()
            }),
            Err(_) => Map::new(),
        };
        Self { folder: folder.to_path_buf(), database: Mutex::new(None), settings: Mutex::new(settings), waiting: Mutex::new(Vec::new()), copying: Mutex::new(None) }
    }

    pub fn with_database<T>(&self, work: impl FnOnce(&mut Connection) -> rusqlite::Result<T>) -> Reply<T> {
        let mut guard = self.database.lock().unwrap_or_else(|e| e.into_inner());
        if guard.is_none() {
            *guard = Some(self.open().map_err(|e| format!("{e} ({})", self.folder.join(DATABASE).display()))?);
        }
        work(guard.as_mut().expect("just opened")).map_err(|e| e.to_string())
    }

    fn open(&self) -> Reply<Connection> {
        fs::create_dir_all(&self.folder).map_err(|e| e.to_string())?;
        let database = Connection::open(self.folder.join(DATABASE)).map_err(|e| e.to_string())?;
        database
            .execute_batch(
                // Write-ahead: a change is one quick addition to a second file, which SQLite merges later.
                "PRAGMA busy_timeout = 3000;
                 PRAGMA journal_mode = WAL;
                 PRAGMA synchronous = FULL;
                 CREATE TABLE IF NOT EXISTS records (
                     kind TEXT NOT NULL,
                     id TEXT NOT NULL,
                     value TEXT NOT NULL,
                     PRIMARY KEY (kind, id)
                 ) WITHOUT ROWID;
                 CREATE TABLE IF NOT EXISTS recordings (
                     id TEXT PRIMARY KEY,
                     value TEXT NOT NULL
                 );",
            )
            .map_err(|e| e.to_string())?;
        self.finish_restore(&database)?;
        Ok(database)
    }

    /// Waits for a save in progress, and merges everything into the one database file.
    pub fn close_database(&self) {
        self.database.lock().unwrap_or_else(|e| e.into_inner()).take();
    }

    pub fn save_settings(&self, settings: &Map<String, Value>) -> Reply<()> {
        fs::create_dir_all(&self.folder).map_err(|e| e.to_string())?;
        let text = serde_json::to_vec_pretty(settings).map_err(|e| e.to_string())?;
        replace_file(&self.folder.join(SETTINGS), &text).map_err(|e| e.to_string())
    }

    pub fn window_place(&self) -> Option<Place> {
        let settings = self.settings.lock().unwrap_or_else(|e| e.into_inner());
        serde_json::from_value(settings.get(WINDOW)?.clone()).ok()
    }

    /// Theme and accent color, like "light sky". The window needs them before the page can read the settings.
    pub fn look(&self) -> String {
        let settings = self.settings.lock().unwrap_or_else(|e| e.into_inner());
        let name = |key: &str, usual: &str| {
            let value = settings.get(key).and_then(Value::as_str).unwrap_or(usual);
            // It ends up in a script, so nothing but plain names gets through.
            let is_name = !value.is_empty() && value.chars().all(|c| c.is_ascii_lowercase() || c == '-');
            if is_name { value.to_owned() } else { usual.to_owned() }
        };
        format!("{} {}", name("theme", "dark"), name("accent", "neon-green"))
    }

    pub fn set_window_place(&self, place: Place) {
        let mut settings = self.settings.lock().unwrap_or_else(|e| e.into_inner());
        settings.insert(WINDOW.into(), serde_json::to_value(place).unwrap_or_default());
    }

    pub fn save_window_place(&self) {
        let settings = self.settings.lock().unwrap_or_else(|e| e.into_inner());
        if settings.contains_key(WINDOW) {
            // Nobody is there to tell when the window is closing, and only its place is at stake.
            let _ = self.save_settings(&settings);
        }
    }
}

/// Writes next to the old file first, so a crash can never leave half a file.
pub fn replace_file(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let new = path.with_extension("new");
    let mut file = fs::File::create(&new)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    fs::rename(new, path)
}

pub type Row = (String, String, String);

pub fn read_rows(db: &mut Connection) -> rusqlite::Result<Vec<Row>> {
    db.prepare("SELECT kind, id, value FROM records")?.query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?.collect()
}

pub fn to_records(rows: Vec<Row>) -> Reply<Vec<Record>> {
    rows.into_iter()
        .map(|(kind, id, text)| {
            let value = serde_json::from_str(&text).map_err(|e| format!("{kind} {id} is damaged: {e}"))?;
            Ok(Record { kind, id, value })
        })
        .collect()
}

#[tauri::command(async)]
pub fn read_all(store: State<Store>) -> Reply<Saved> {
    let records = to_records(store.with_database(read_rows)?)?;
    let mut settings = store.settings.lock().unwrap_or_else(|e| e.into_inner()).clone();
    settings.remove(WINDOW);
    Ok(Saved { records, settings })
}

/// Big and many, so they have a table of their own and are only read one at a time.
const RECORDING: &str = "recording";

#[tauri::command(async)]
pub fn read_recording(store: State<Store>, id: String) -> Reply<Option<Value>> {
    let text = store.with_database(|db| {
        db.query_row("SELECT value FROM recordings WHERE id = ?1", [&id], |row| row.get::<_, String>(0)).optional()
    })?;
    text.map(|t| serde_json::from_str(&t).map_err(|e| format!("The recording is damaged: {e}"))).transpose()
}

/// The recordings of many solves for a backup file, one line for each. The line is empty when there is none.
#[tauri::command(async)]
pub fn read_recordings(store: State<Store>, ids: Vec<String>) -> Reply<Response> {
    let text = store.with_database(|db| {
        let mut find = db.prepare("SELECT value FROM recordings WHERE id = ?1")?;
        let mut text = String::new();
        for id in &ids {
            if let Some(value) = find.query_row([id], |row| row.get::<_, String>(0)).optional()? {
                text.push_str(&value.replace('\n', " "));
            }
            text.push('\n');
        }
        Ok(text)
    })?;
    Ok(Response::new(text.into_bytes()))
}

/// Recordings from a backup file, before the solves they belong to. Until those come, nobody sees them. The ones that are here already stay.
/// Returns which ones were new.
#[tauri::command(async)]
pub fn add_recordings(store: State<Store>, request: Request) -> Reply<Vec<String>> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("The recordings did not arrive.".into());
    };
    let list: Vec<(String, String)> = serde_json::from_slice(bytes).map_err(|e| e.to_string())?;
    store.with_database(|db| {
        let work = db.transaction()?;
        let mut new = Vec::new();
        for (id, value) in list {
            if work.execute("INSERT OR IGNORE INTO recordings (id, value) VALUES (?1, ?2)", params![id, value])? > 0 {
                new.push(id);
            }
        }
        work.commit()?;
        Ok(new)
    })
}

/// Takes back what `add_recordings` added, when the rest could not be saved.
#[tauri::command(async)]
pub fn remove_recordings(store: State<Store>, ids: Vec<String>) -> Reply<()> {
    store.with_database(|db| {
        let work = db.transaction()?;
        for id in &ids {
            work.execute("DELETE FROM recordings WHERE id = ?1", [id])?;
        }
        work.commit()
    })
}

const ORPHANS: &str = "FROM recordings WHERE id NOT IN (SELECT id FROM records WHERE kind = 'solve')";

/// Removes the recordings of solves that no longer exist. A backup may still have the solve, so they are copied there first.
#[tauri::command(async)]
pub fn tidy_recordings(store: State<Store>) -> Reply<()> {
    let orphans: i64 = store.with_database(|db| db.query_row(&format!("SELECT count(*) {ORPHANS}"), [], |row| row.get(0)))?;
    if orphans == 0 {
        return Ok(());
    }
    if store.folder.join("backups").exists() {
        store.copy_recordings(true)?;
    }
    store.with_database(|db| db.execute(&format!("DELETE {ORPHANS}"), [])).map(|_| ())
}

/// All of the changes are saved, or none of them.
#[tauri::command(async)]
pub fn write_records(store: State<Store>, changes: Vec<Change>) -> Reply<()> {
    write_all(&store, changes)
}

/// The same for a long list, which comes in pieces so that the window never waits. Nothing is saved before the last one.
#[tauri::command(async)]
pub fn write_many(store: State<Store>, request: Request) -> Reply<()> {
    let is = |name: &str| request.headers().get(name).is_some_and(|v| v == "yes");
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("The changes did not arrive.".into());
    };
    let piece: Vec<Change> = serde_json::from_slice(bytes).map_err(|e| e.to_string())?;
    let mut waiting = store.waiting.lock().unwrap_or_else(|e| e.into_inner());
    if is("first") {
        waiting.clear();
    }
    waiting.extend(piece);
    if !is("last") {
        return Ok(());
    }
    write_all(&store, std::mem::take(&mut waiting))
}

fn write_all(store: &Store, changes: Vec<Change>) -> Reply<()> {
    store.with_database(|db| {
        let work = db.transaction()?;
        for Change { kind, id, value } in &changes {
            match value {
                Some(value) if kind == RECORDING => {
                    work.execute("INSERT OR REPLACE INTO recordings (id, value) VALUES (?1, ?2)", params![id, value.to_string()])?
                }
                Some(value) => work.execute(
                    "INSERT INTO records (kind, id, value) VALUES (?1, ?2, ?3)
                     ON CONFLICT (kind, id) DO UPDATE SET value = excluded.value",
                    params![kind, id, value.to_string()],
                )?,
                None => work.execute("DELETE FROM records WHERE kind = ?1 AND id = ?2", params![kind, id])?,
            };
        }
        work.commit()
    })
}

#[tauri::command(async)]
pub fn write_settings(store: State<Store>, mut settings: Map<String, Value>) -> Reply<()> {
    let mut saved = store.settings.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(place) = saved.remove(WINDOW) {
        settings.insert(WINDOW.into(), place);
    }
    *saved = settings;
    store.save_settings(&saved)?;
    drop(saved);
    // Newer than the ones of a restore that could not write its settings.
    store.with_database(|db| crate::backups::forget_pending(db))
}
