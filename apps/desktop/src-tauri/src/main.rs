mod assistant;
mod calendars;
mod capture;
mod files;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(capture::plugin())
        .setup(|app| {
            capture::register(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            assistant::assistant_has_key,
            assistant::assistant_save_key,
            assistant::assistant_remove_key,
            assistant::assistant_complete,
            calendars::calendar_fetch,
            files::files_pick,
            files::files_path,
            files::files_open,
            files::files_remove_unused,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
