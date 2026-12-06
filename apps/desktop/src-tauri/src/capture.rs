//! Capture from anywhere: Control-Option-Space, pressed in any app, brings
//! ATLAS forward and opens quick capture. The shortcut is registered here,
//! not by the web view, which only hears that it was pressed.

use tauri::{AppHandle, Emitter, Manager, Runtime};
use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut, ShortcutState};

/// What the web view listens for.
const EVENT: &str = "atlas://capture";

fn shortcut() -> Shortcut {
    Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::Space)
}

fn bring_forward<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
    let _ = app.emit(EVENT, ());
}

pub fn plugin<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    let capture = shortcut();
    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(move |app, pressed, event| {
            if pressed == &capture && event.state() == ShortcutState::Pressed {
                bring_forward(app);
            }
        })
        .build()
}

/// Registers the shortcut once the app is running. If another app holds it,
/// ATLAS runs without it: quick capture is still in the app (Command-K).
pub fn register<R: Runtime>(app: &AppHandle<R>) {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    if let Err(error) = app.global_shortcut().register(shortcut()) {
        eprintln!("The quick capture shortcut could not be registered: {error}");
    }
}
