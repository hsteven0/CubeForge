//! The window: its smallest size, and remembering where it was.

use std::path::Path;
use std::sync::mpsc::{channel, Sender};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::window::Color;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, State, Theme, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Window, WindowEvent};

use crate::data::Store;
use crate::files::Saving;
use crate::icon;

/// The color behind the page. The same as --window in src/theme/tokens.css, which a test checks.
const DARK: Color = Color(0x00, 0x00, 0x00, 0xff);
const LIGHT: Color = Color(0xc6, 0xcb, 0xd3, 0xff);

const SMALLEST: (f64, f64) = (1100.0, 700.0);
/// At least this much of the title bar must be on a screen, or the window opens in the middle.
const REACHABLE: i32 = 100;

/// How long the page may take to save its last changes before the window closes anyway.
const LAST_SAVE: Duration = Duration::from_secs(5);

/// Set while the window waits for the last save. Whoever sends something here lets it close.
#[derive(Default)]
pub struct Closing(Mutex<Option<Sender<()>>>);

impl Closing {
    pub fn has_begun(&self) -> bool {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).is_some()
    }
}

/// The size is in logical pixels and the position in real ones, like Windows reports them.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Place {
    pub x: i32,
    pub y: i32,
    pub width: f64,
    pub height: f64,
    pub maximized: bool,
}

pub fn open(app: &AppHandle, web_data: &Path, place: Option<Place>, look: &str) -> tauri::Result<()> {
    let size = place.map_or(SMALLEST, |p| (p.width.max(SMALLEST.0), p.height.max(SMALLEST.1)));
    let scale = place.and_then(|p| screen_scale(app, &p));
    let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
        .title("CubeForge")
        .inner_size(size.0, size.1)
        .min_inner_size(SMALLEST.0, SMALLEST.1)
        .decorations(false)
        .shadow(true)
        .background_color(if look.starts_with("light ") { LIGHT } else { DARK })
        // For public/first-look.js
        .initialization_script(format!("window.__cubeforgeLook = '{look}';"))
        .data_directory(web_data.to_path_buf())
        .visible(false)
        // So that a .txt file can be dropped on the page.
        .disable_drag_drop_handler();
    // The place has to be right from the start, or a maximized window forgets where to go back to.
    builder = match (place, scale) {
        (Some(p), Some(scale)) => builder.position(f64::from(p.x) / scale, f64::from(p.y) / scale),
        _ => builder.center(),
    };
    let window = builder.build()?;
    // Before anything that could show it
    if look.starts_with("system ") && window.theme()? == Theme::Light {
        window.set_background_color(Some(LIGHT))?;
    }
    match (place, scale) {
        (Some(p), _) if p.maximized => window.maximize()?,
        (Some(p), Some(_)) => {
            // Again in real pixels, because screens can have different scales.
            window.set_position(PhysicalPosition::new(p.x, p.y))?;
            window.set_size(tauri::LogicalSize::new(size.0, size.1))?;
        }
        _ => {}
    }
    icon::set(&window.as_ref().window(), window.scale_factor()?);
    window.show()
}

/// The scale of the screen this place is on, or none when the title bar would be out of reach.
fn screen_scale(app: &AppHandle, place: &Place) -> Option<f64> {
    let screens = app.available_monitors().unwrap_or_default();
    let screen = screens.iter().find(|m| {
        let (left, top) = (m.position().x, m.position().y);
        let (right, bottom) = (left + m.size().width as i32, top + m.size().height as i32);
        let width = (place.width * m.scale_factor()) as i32;
        place.x + width >= left + REACHABLE && place.x <= right - REACHABLE && place.y >= top - 10 && place.y <= bottom - REACHABLE
    })?;
    Some(screen.scale_factor())
}

/// Follows the window as it moves, and writes the place down when it loses focus or closes.
pub fn on_event(window: &Window, event: &WindowEvent) {
    let store = window.state::<Store>();
    match event {
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
            if let Some(place) = current(window, store.window_place()) {
                store.set_window_place(place);
            }
        }
        WindowEvent::ScaleFactorChanged { scale_factor, .. } => icon::set(window, *scale_factor),
        WindowEvent::Focused(false) => store.save_window_place(),
        WindowEvent::CloseRequested { api, .. } => {
            // Changes can still be on their way here, for example behind the first backup of a day.
            api.prevent_close();
            close_when_saved(window);
        }
        _ => {}
    }
}

fn close_when_saved(window: &Window) {
    let (saved, is_saved) = channel();
    {
        let closing = window.state::<Closing>();
        let mut closing = closing.0.lock().unwrap_or_else(|e| e.into_inner());
        if closing.is_some() {
            return;
        }
        *closing = Some(saved);
    }
    let window = window.clone();
    thread::spawn(move || {
        if window.emit("closing", ()).is_ok() {
            // When the page doesn't answer, there is nothing more to wait for.
            let _ = is_saved.recv_timeout(LAST_SAVE);
        }
        let store = window.state::<Store>();
        store.save_window_place();
        store.close_database();
        window.state::<Saving>().give_up();
        let _ = window.destroy();
    });
}

/// The page changed between dark and light.
#[tauri::command]
pub fn match_theme(window: WebviewWindow, is_light: bool) -> Result<(), String> {
    window.set_background_color(Some(if is_light { LIGHT } else { DARK })).map_err(|e| e.to_string())
}

/// The page has nothing left to save.
#[tauri::command]
pub fn everything_saved(closing: State<Closing>) {
    if let Some(saved) = closing.0.lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
        let _ = saved.send(());
    }
}

fn current(window: &Window, before: Option<Place>) -> Option<Place> {
    if window.is_minimized().ok()? || !window.is_visible().ok()? {
        return None;
    }
    if window.is_maximized().ok()? {
        // Keep the size it goes back to.
        return before.map(|p| Place { maximized: true, ..p });
    }
    let position = window.outer_position().ok()?;
    let size = window.inner_size().ok()?.to_logical::<f64>(window.scale_factor().ok()?);
    Some(Place { x: position.x, y: position.y, width: size.width, height: size.height, maximized: false })
}
