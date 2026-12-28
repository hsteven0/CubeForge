#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod backups;
mod bluetooth;
mod data;
mod files;
mod fonts;
mod icon;
mod only_one;
mod slot;
mod tables;
mod window;

use tauri::Manager;

fn main() {
    tauri::Builder::default()
        .manage(bluetooth::Bluetooth::default())
        .manage(window::Closing::default())
        .manage(files::Saving::default())
        .setup(|app| {
            let folders = data::Folders::find(app.handle())?;
            only_one::enter(app.handle(), &folders.data);
            let store = data::Store::new(&folders.data);
            let (place, look) = (store.window_place(), store.look());
            app.manage(store);
            window::open(app.handle(), &folders.web, place, &look)?;
            Ok(())
        })
        .on_window_event(window::on_event)
        .invoke_handler(tauri::generate_handler![
            data::read_all,
            data::write_records,
            data::write_many,
            data::read_recording,
            data::read_recordings,
            data::add_recordings,
            data::remove_recordings,
            data::tidy_recordings,
            data::write_settings,
            backups::last_backup,
            backups::back_up,
            backups::list_backups,
            backups::read_backup,
            backups::restore_backup,
            backups::restore_from_file,
            window::everything_saved,
            window::match_theme,
            files::choose_place,
            files::write_file,
            files::give_up_file,
            files::open_folder,
            files::open_project,
            fonts::list_fonts,
            fonts::save_font,
            fonts::read_font,
            tables::read_table,
            tables::write_table,
            bluetooth::cube_scan,
            bluetooth::cube_stop_scan,
            bluetooth::cube_connect,
            bluetooth::cube_send,
            bluetooth::cube_disconnect,
            bluetooth::open_bluetooth_settings
        ])
        .run(tauri::generate_context!())
        .expect("could not start CubeForge");
}
