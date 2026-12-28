//! Copies of everything, and going back to one.
//!
//! Each backup is a folder: `backups/2026-12-24` for the daily one, and `backups/2026-12-24 21-05-33-120 by-hand` for others.
//! Each kind only pushes out its own old ones. Recordings are big and never change, so all backups share one copy of them.

use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use rusqlite::{params, Connection, OpenFlags};
use serde::Serialize;
use serde_json::{Map, Value};
use tauri::State;

use crate::data::{read_rows, to_records, Change, Reply, Row, Saved, Store, DATABASE, SETTINGS, WINDOW};

const KEPT: usize = 10;
const KINDS: [&str; 3] = ["by-hand", "before-restore", "before-update"];
/// Holds the settings of a restore until they are in their own file.
const PENDING: &str = "pending_settings";

/// Like 2026-12-24.
fn is_day(text: &str) -> bool {
    text.len() == 10 && text.bytes().enumerate().all(|(i, b)| if i == 4 || i == 7 { b == b'-' } else { b.is_ascii_digit() })
}

/// Which kind a backup is, going by its name. "" is a daily one, and None isn't a backup.
fn kind_of(name: &str) -> Option<&str> {
    if is_day(name) {
        return Some("");
    }
    let mut parts = name.split(' ');
    let (day, time, kind) = (parts.next()?, parts.next()?, parts.next()?);
    let is_time = !time.is_empty() && time.bytes().all(|b| b.is_ascii_digit() || b == b'-');
    (parts.next().is_none() && is_day(day) && is_time && KINDS.contains(&kind)).then_some(kind)
}

fn text<E: ToString>(error: E) -> String {
    error.to_string()
}

fn open_to_read(path: &Path) -> rusqlite::Result<Connection> {
    Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX)
}

fn is_pending(db: &Connection) -> rusqlite::Result<bool> {
    db.query_row("SELECT count(*) > 0 FROM sqlite_master WHERE name = ?1", [PENDING], |row| row.get(0))
}

pub fn forget_pending(db: &mut Connection) -> rusqlite::Result<()> {
    if is_pending(db)? {
        db.execute_batch(&format!("DROP TABLE {PENDING}"))?;
    }
    Ok(())
}

#[derive(Serialize)]
pub struct Backup {
    pub name: String,
    /// When it was made, in ms since 1970.
    at: Option<u64>,
    /// None when it can't be read.
    pub solves: Option<i64>,
}

#[derive(Serialize)]
pub struct Restored {
    /// Recordings that belong to these solves but aren't anywhere any more.
    pub missing: usize,
}

impl Store {
    fn backup_folder(&self) -> PathBuf {
        self.folder.join("backups")
    }

    fn backup_names(&self) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(self.backup_folder())
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|entry| entry.file_name().into_string().ok())
            .filter(|name| kind_of(name).is_some())
            .collect();
        names.sort();
        names
    }

    pub fn newest_daily(&self) -> Option<String> {
        self.backup_names().into_iter().rfind(|name| is_day(name))
    }

    pub fn make_backup(&self, name: &str, wait: bool, keep: Option<&str>) -> Reply<()> {
        let kind = kind_of(name).ok_or_else(|| format!("\"{name}\" is not a name for a backup"))?;
        let folder = self.backup_folder();
        let finished = folder.join(name);
        // A backup is never replaced. The first one of a day is from before anything changed that day.
        if finished.exists() {
            return if kind.is_empty() { Ok(()) } else { Err("There already is a backup with this name.".into()) };
        }
        // Built under another name first, so an interrupted backup never counts as one.
        let unfinished = folder.join("unfinished");
        let _ = fs::remove_dir_all(&unfinished);
        fs::create_dir_all(&unfinished).map_err(text)?;
        let copy = unfinished.join(DATABASE);
        self.with_database(|db| {
            db.execute("ATTACH ?1 AS copy", [copy.to_string_lossy()])?;
            let copied = db.execute_batch(
                "BEGIN;
                 CREATE TABLE copy.records (
                     kind TEXT NOT NULL,
                     id TEXT NOT NULL,
                     value TEXT NOT NULL,
                     PRIMARY KEY (kind, id)
                 ) WITHOUT ROWID;
                 INSERT INTO copy.records SELECT kind, id, value FROM main.records;
                 COMMIT;",
            );
            if copied.is_err() {
                let _ = db.execute_batch("ROLLBACK");
            }
            db.execute_batch("DETACH copy")?;
            copied
        })?;
        {
            let settings = self.settings.lock().unwrap_or_else(|e| e.into_inner());
            fs::write(unfinished.join(SETTINGS), serde_json::to_vec_pretty(&*settings).map_err(text)?).map_err(text)?;
        }
        // Before it counts, so a backup that says it is done has its recordings too.
        if wait {
            self.copy_recordings(true)?;
        }
        fs::rename(unfinished, finished).map_err(text)?;

        let same: Vec<String> = self.backup_names().into_iter().filter(|n| kind_of(n) == Some(kind)).collect();
        for old in &same[..same.len().saturating_sub(KEPT)] {
            if Some(old.as_str()) != keep {
                let _ = fs::remove_dir_all(folder.join(old));
            }
        }
        // What fails today is copied tomorrow.
        if wait { Ok(()) } else { self.copy_recordings(false) }
    }

    /// Adds new recordings to the shared copy. With its own connection, so nothing that has to be saved waits for it.
    pub fn copy_recordings(&self, wait: bool) -> Reply<()> {
        let mut copying = self.copying.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(before) = copying.take() {
            if !wait && !before.is_finished() {
                *copying = Some(before);
                return Ok(());
            }
            let _ = before.join();
        }
        let (from, to) = (self.folder.join(DATABASE), self.backup_folder().join("recordings.db"));
        if wait {
            return copy_new_recordings(&from, &to).map_err(|e| format!("The recordings could not be copied. {e}"));
        }
        *copying = Some(std::thread::spawn(move || copy_new_recordings(&from, &to).map_err(text)));
        Ok(())
    }

    fn list(&self) -> Vec<Backup> {
        let count = |path: &Path| -> rusqlite::Result<i64> {
            open_to_read(path)?.query_row("SELECT count(*) FROM records WHERE kind = 'solve'", [], |row| row.get(0))
        };
        self.backup_names()
            .into_iter()
            .rev()
            .map(|name| {
                let path = self.backup_folder().join(&name).join(DATABASE);
                let changed = fs::metadata(&path).and_then(|m| m.modified()).ok();
                Backup { at: changed.and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64), solves: count(&path).ok(), name }
            })
            .collect()
    }

    /// Everything in a backup, after checking all of it.
    pub fn read(&self, name: &str) -> Reply<(Vec<Row>, Saved)> {
        if kind_of(name).is_none() {
            return Err(format!("\"{name}\" is not a backup"));
        }
        let folder = self.backup_folder().join(name);
        let path = folder.join(DATABASE);
        let damaged = |e: String| format!("This backup is damaged. {e}");
        if !path.exists() {
            return Err(damaged(format!("{DATABASE} is missing.")));
        }
        let read = || -> rusqlite::Result<(String, Vec<Row>)> {
            let mut db = open_to_read(&path)?;
            Ok((db.query_row("PRAGMA integrity_check", [], |row| row.get(0))?, read_rows(&mut db)?))
        };
        let (check, rows) = read().map_err(|e| damaged(e.to_string()))?;
        if check != "ok" {
            return Err(damaged(check));
        }
        let records = to_records(rows.clone()).map_err(&damaged)?;
        let bytes = fs::read(folder.join(SETTINGS)).map_err(|e| damaged(format!("{SETTINGS}: {e}")))?;
        let mut settings: Map<String, Value> = serde_json::from_slice(&bytes).map_err(|e| damaged(format!("{SETTINGS}: {e}")))?;
        settings.remove(WINDOW);
        Ok((rows, Saved { records, settings }))
    }

    /// Everything changes in one transaction, or nothing does. The settings go along in a table of their own, and are only
    /// written to their file afterwards. When that is interrupted, opening the database the next time finishes it.
    pub fn restore(&self, name: &str, safety: &str, latest: u64) -> Reply<Restored> {
        let (rows, Saved { records, settings }) = self.read(name)?;
        let version = records.iter().find(|r| r.kind == "format" && r.id == "version").and_then(|r| r.value.as_u64());
        if version.is_some_and(|v| v > latest) {
            return Err("This backup was made by a newer version of CubeForge.".into());
        }
        let wanted: HashSet<String> = records.iter().filter(|r| r.kind == "solve" && r.value.get("recording").is_some()).map(|r| r.id.clone()).collect();
        self.replace_all(rows, &wanted, settings, safety, Some(name))
    }

    /// The same for what was in a backup file. Its recordings are here already.
    pub fn restore_file(&self, records: Vec<Change>, settings: Map<String, Value>, safety: &str) -> Reply<Restored> {
        let rows = records.into_iter().map(|Change { kind, id, value }| (kind, id, value.unwrap_or_default().to_string())).collect();
        self.replace_all(rows, &HashSet::new(), settings, safety, None)
    }

    fn replace_all(&self, rows: Vec<Row>, wanted: &HashSet<String>, mut settings: Map<String, Value>, safety: &str, keep: Option<&str>) -> Reply<Restored> {
        self.make_backup(safety, true, keep)?;
        settings.remove(WINDOW);
        let shared = self.backup_folder().join("recordings.db");
        let settings_text = Value::Object(settings).to_string();
        let missing = self.with_database(|db| {
            let work = db.transaction()?;
            let have: HashSet<String> = work.prepare("SELECT id FROM recordings")?.query_map([], |row| row.get(0))?.collect::<rusqlite::Result<_>>()?;
            let mut missing = 0;
            {
                let copy = Connection::open(&shared)?;
                let mut find = copy.prepare("SELECT value FROM recordings WHERE id = ?1")?;
                let mut add = work.prepare("INSERT INTO recordings (id, value) VALUES (?1, ?2)")?;
                for id in wanted.iter().filter(|id| !have.contains(*id)) {
                    match find.query_row([id], |row| row.get::<_, String>(0)) {
                        Ok(value) => add.execute(params![id, value]).map(|_| ())?,
                        Err(rusqlite::Error::QueryReturnedNoRows) => missing += 1,
                        Err(e) => return Err(e),
                    }
                }
                work.execute("DELETE FROM records", [])?;
                let mut insert = work.prepare("INSERT INTO records (kind, id, value) VALUES (?1, ?2, ?3)")?;
                for (kind, id, value) in &rows {
                    insert.execute(params![kind, id, value])?;
                }
                work.execute_batch(&format!("DROP TABLE IF EXISTS {PENDING}; CREATE TABLE {PENDING} (value TEXT NOT NULL)"))?;
                work.execute(&format!("INSERT INTO {PENDING} (value) VALUES (?1)"), [&settings_text])?;
            }
            work.commit()?;
            Ok(missing)
        })?;
        // From here on the new data counts, whatever happens.
        self.with_database(|db| {
            let _ = self.finish_restore(db);
            Ok(())
        })?;
        Ok(Restored { missing })
    }

    /// Puts the settings of a restore in their file. Nothing to do otherwise.
    pub fn finish_restore(&self, db: &Connection) -> Reply<()> {
        if !is_pending(db).map_err(text)? {
            return Ok(());
        }
        let value: String = db.query_row(&format!("SELECT value FROM {PENDING}"), [], |row| row.get(0)).map_err(text)?;
        let mut next: Map<String, Value> = serde_json::from_str(&value).map_err(text)?;
        let mut settings = self.settings.lock().unwrap_or_else(|e| e.into_inner());
        // The window stays where it is.
        if let Some(place) = settings.remove(WINDOW) {
            next.insert(WINDOW.into(), place);
        }
        *settings = next;
        self.save_settings(&settings)?;
        db.execute_batch(&format!("DROP TABLE {PENDING}")).map_err(text)
    }
}

fn copy_new_recordings(from: &Path, to: &Path) -> rusqlite::Result<()> {
    let db = Connection::open(from)?;
    db.execute_batch("PRAGMA busy_timeout = 3000;")?;
    db.execute("ATTACH ?1 AS copy", [to.to_string_lossy()])?;
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS copy.recordings (id TEXT PRIMARY KEY, value TEXT NOT NULL);
         INSERT INTO copy.recordings SELECT id, value FROM main.recordings
             WHERE id NOT IN (SELECT id FROM copy.recordings);",
    )
}

/// The day of the newest daily backup.
#[tauri::command(async)]
pub fn last_backup(store: State<Store>) -> Option<String> {
    store.newest_daily()
}

/// With `wait` it only says it is done once the recordings are copied as well.
#[tauri::command(async)]
pub fn back_up(store: State<Store>, name: String, wait: bool) -> Reply<()> {
    store.make_backup(&name, wait, None)
}

#[tauri::command(async)]
pub fn list_backups(store: State<Store>) -> Vec<Backup> {
    store.list()
}

#[tauri::command(async)]
pub fn read_backup(store: State<Store>, name: String) -> Reply<Saved> {
    store.read(&name).map(|(_, saved)| saved)
}

#[tauri::command(async)]
pub fn restore_backup(store: State<Store>, name: String, safety: String, latest: u64) -> Reply<Restored> {
    store.restore(&name, &safety, latest)
}

/// All records of a backup file came before, in pieces. Now everything is replaced, or nothing is.
#[tauri::command(async)]
pub fn restore_from_file(store: State<Store>, settings: Map<String, Value>, safety: String) -> Reply<Restored> {
    let records = std::mem::take(&mut *store.waiting.lock().unwrap_or_else(|e| e.into_inner()));
    store.restore_file(records, settings, &safety)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A store in an empty folder, with these solves. Every one has a recording.
    fn store(name: &str, solves: &[&str]) -> Store {
        let folder = std::env::temp_dir().join(format!("cubeforge-test-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        let store = Store::new(&folder);
        store.with_database(|db| { db.execute("INSERT INTO records VALUES ('format', 'version', '1')", []) }).unwrap();
        add(&store, solves);
        set(&store, "White");
        store
    }

    fn add(store: &Store, solves: &[&str]) {
        store
            .with_database(|db| {
                for id in solves {
                    db.execute("INSERT INTO records VALUES ('solve', ?1, '{\"recording\":\"complete\"}')", [id])?;
                    db.execute("INSERT INTO recordings VALUES (?1, ?2)", params![id, format!("\"of {id}\"")])?;
                }
                Ok(())
            })
            .unwrap();
    }

    fn remove(store: &Store, solve: &str) {
        store
            .with_database(|db| {
                db.execute("DELETE FROM records WHERE id = ?1", [solve])?;
                db.execute("DELETE FROM recordings WHERE id = ?1", [solve])
            })
            .unwrap();
    }

    fn set(store: &Store, top: &str) {
        let mut settings = store.settings.lock().unwrap();
        settings.insert("top".into(), top.into());
        store.save_settings(&settings).unwrap();
    }

    /// Solves, recordings and the top color, from the disk.
    fn all(store: &Store) -> (Vec<String>, Vec<String>, String) {
        let ids = |sql: &str| store.with_database(|db| db.prepare(sql)?.query_map([], |r| r.get(0))?.collect()).unwrap();
        let settings: Value = serde_json::from_slice(&fs::read(store.folder.join(SETTINGS)).unwrap()).unwrap();
        (ids("SELECT id FROM records WHERE kind = 'solve' ORDER BY id"), ids("SELECT id FROM recordings ORDER BY id"), settings["top"].as_str().unwrap().into())
    }

    const SAFETY: &str = "2026-12-25 10-00-00-000 before-restore";

    #[test]
    fn solves_recordings_and_settings_come_back_together_and_undo_works() {
        let s = store("together", &["a", "b"]);
        // Deleting below goes around the app, which would wait for the copy first.
        s.make_backup("2026-12-24", true, None).unwrap();
        remove(&s, "a");
        add(&s, &["c"]);
        set(&s, "Yellow");
        assert_eq!(s.restore("2026-12-24", SAFETY, 1).unwrap().missing, 0);
        let (solves, recordings, top) = all(&s);
        assert_eq!((solves, top.as_str()), (vec!["a".to_string(), "b".into()], "White"));
        assert!(recordings.contains(&"a".into()) && recordings.contains(&"b".into()));
        s.restore(SAFETY, "2026-12-25 10-00-01-000 before-restore", 1).unwrap();
        assert_eq!((all(&s).0, all(&s).2.as_str()), (vec!["b".to_string(), "c".into()], "Yellow"));
        assert!(!s.with_database(|db| is_pending(db)).unwrap());
    }

    #[test]
    fn a_file_replaces_everything_and_undo_brings_it_back() {
        let s = store("file", &["a", "b"]);
        let record = |kind: &str, id: &str, value: Value| Change { kind: kind.into(), id: id.into(), value: Some(value) };
        let from_file = || vec![record("format", "version", 1.into()), record("solve", "c", serde_json::json!({ "recording": "complete" }))];
        let settings = || serde_json::json!({ "top": "Red", "window": { "x": -5000 } }).as_object().unwrap().clone();
        // Twice the same record can't be saved, so nothing changes.
        let twice = from_file().into_iter().chain(from_file()).collect();
        assert!(s.restore_file(twice, settings(), "2026-12-25 09-00-00-000 before-restore").is_err());
        assert_eq!((all(&s).0.len(), all(&s).2.as_str()), (2, "White"));
        s.with_database(|db| db.execute("INSERT INTO recordings VALUES ('c', '1')", [])).unwrap();
        s.restore_file(from_file(), settings(), SAFETY).unwrap();
        assert_eq!((all(&s).0, all(&s).2.as_str()), (vec!["c".to_string()], "Red"));
        assert!(s.settings.lock().unwrap().get(WINDOW).is_none(), "the window of another PC");
        for id in ["a", "b"] {
            s.with_database(|db| db.execute("DELETE FROM recordings WHERE id = ?1", [id])).unwrap();
        }
        assert_eq!(s.restore(SAFETY, "2026-12-25 10-00-01-000 before-restore", 1).unwrap().missing, 0);
        assert_eq!((all(&s).0, all(&s).2.as_str()), (vec!["a".to_string(), "b".into()], "White"));
    }

    #[test]
    fn a_full_disk_changes_nothing() {
        let s = store("full", &["a", "b"]);
        s.make_backup("2026-12-24", true, None).unwrap();
        s.with_database(|db| {
            let pages: i64 = db.query_row("PRAGMA page_count", [], |r| r.get(0))?;
            db.query_row(&format!("PRAGMA max_page_count = {}", pages + 3), [], |r| r.get::<_, i64>(0))
        })
        .unwrap();
        let big = |i: usize| Change { kind: "solve".into(), id: format!("n{i}"), value: Some(serde_json::json!({ "note": "x".repeat(900) })) };
        let problem = s.restore_file((0..200).map(big).collect(), serde_json::json!({ "top": "Red" }).as_object().unwrap().clone(), SAFETY).err().unwrap();
        assert!(problem.contains("full"), "{problem}");
        assert_eq!((all(&s).0, all(&s).2.as_str()), (vec!["a".to_string(), "b".into()], "White"));
        assert!(!s.with_database(|db| is_pending(db)).unwrap());
        // And when there is no room for the copy of what is here now.
        fs::rename(s.backup_folder(), s.folder.join("away")).unwrap();
        fs::write(s.backup_folder(), "a file where the folder should be").unwrap();
        assert!(s.restore_file(vec![big(1)], Map::new(), "2026-12-25 12-00-00-000 before-restore").is_err());
        assert_eq!((all(&s).0, all(&s).2.as_str()), (vec!["a".to_string(), "b".into()], "White"));
    }

    #[test]
    fn a_restore_that_stopped_before_its_settings_is_finished_on_the_next_start() {
        let s = store("pending", &["a"]);
        s.with_database(|db| db.execute_batch(&format!("CREATE TABLE {PENDING} (value TEXT NOT NULL); INSERT INTO {PENDING} VALUES ('{{\"top\":\"Red\"}}')"))).unwrap();
        s.close_database();
        let again = Store::new(&s.folder);
        assert_eq!(all(&again).2, "White", "the file is still the old one");
        again.with_database(|_| Ok(())).unwrap();
        assert_eq!(all(&again).2, "Red");
        assert_eq!(again.settings.lock().unwrap()["top"], "Red");
        assert!(!again.with_database(|db| is_pending(db)).unwrap());
    }

    #[test]
    fn damaged_newer_and_made_up_ones_change_nothing() {
        let s = store("refused", &["a"]);
        for name in ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"] {
            s.make_backup(name, true, None).unwrap();
        }
        add(&s, &["b"]);
        let at = |name: &str, file: &str| s.backup_folder().join(name).join(file);
        let bytes = fs::read(at("2026-12-01", DATABASE)).unwrap();
        fs::write(at("2026-12-01", DATABASE), &bytes[..bytes.len() / 2]).unwrap();
        fs::write(at("2026-12-02", SETTINGS), "{ no").unwrap();
        Connection::open(at("2026-12-03", DATABASE)).unwrap().execute("UPDATE records SET value = '2' WHERE kind = 'format'", []).unwrap();
        Connection::open(at("2026-12-04", DATABASE)).unwrap().execute("UPDATE records SET value = '{ no' WHERE kind = 'solve'", []).unwrap();
        fs::remove_file(at("2026-12-05", SETTINGS)).unwrap();
        for name in ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "..", "../../x"] {
            assert!(s.restore(name, SAFETY, 1).is_err(), "{name}");
        }
        assert_eq!(all(&s).0, ["a", "b"]);
        assert_eq!(s.backup_names().len(), 5, "not even a safety copy");
    }

    #[test]
    fn no_kind_pushes_out_another_and_the_one_being_restored_stays() {
        let s = store("kept", &["a"]);
        for i in 10..22 {
            s.make_backup(&format!("2026-11-{i}"), false, None).unwrap();
        }
        let safe = |i: usize| format!("2026-12-01 10-00-{i:02}-000 before-restore");
        for i in 0..10 {
            s.make_backup(&safe(i), true, None).unwrap();
        }
        for i in 0..12 {
            s.make_backup(&format!("2026-12-01 11-00-{i:02}-000 by-hand"), true, None).unwrap();
        }
        assert_eq!(s.backup_names().len(), 30);
        assert_eq!(s.newest_daily().unwrap(), "2026-11-21");
        s.restore(&safe(0), &safe(10), 1).unwrap();
        assert!(s.backup_names().contains(&safe(0)));
        s.make_backup("2026-11-21", false, None).unwrap();
        assert!(s.make_backup(&safe(10), true, None).is_err(), "nothing is replaced");
    }

    #[test]
    fn recordings_that_are_gone_are_counted_and_a_broken_copy_stops_everything() {
        let s = store("lost", &["a", "b"]);
        s.make_backup("2026-12-24", true, None).unwrap();
        remove(&s, "a");
        let shared = s.backup_folder().join("recordings.db");
        fs::write(&shared, "this is not a database at all, but long enough to look at").unwrap();
        assert!(s.restore("2026-12-24", SAFETY, 1).is_err());
        assert_eq!(all(&s).0, ["b"]);
        fs::remove_file(&shared).unwrap();
        assert_eq!(s.restore("2026-12-24", SAFETY, 1).unwrap().missing, 1);
    }

    #[test]
    fn it_waits_for_the_recordings_that_are_still_being_copied() {
        let s = store("waits", &[]);
        let many: Vec<String> = (0..3000).map(|i| format!("s{i:05}")).collect();
        add(&s, &many.iter().map(String::as_str).collect::<Vec<_>>());
        s.make_backup("2026-12-24", false, None).unwrap();
        s.with_database(|db| db.execute_batch("DELETE FROM records WHERE kind = 'solve'")).unwrap();
        assert_eq!(s.restore("2026-12-24", SAFETY, 1).unwrap().missing, 0);
        assert_eq!(all(&s).1.len(), 3000);
    }
}
