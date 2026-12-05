//! Imported files.
//!
//! A file the person imports is copied into a `files` folder beside the
//! database, under a name ATLAS chooses, so moving or deleting the original
//! changes nothing. The web view never handles paths on the Mac: the file
//! chooser runs here, and every other command takes only a stored name,
//! which is checked to be a plain name inside the files folder.

use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::time::{Duration, SystemTime};

use serde::Serialize;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

/// A stored file is only removed as unused once it is this old, so a file
/// copied in while its document is still being saved is never removed.
const UNUSED_GRACE: Duration = Duration::from_secs(60 * 60);

const IMAGE_EXTENSIONS: [&str; 10] = [
    "png", "jpg", "jpeg", "gif", "webp", "heic", "svg", "bmp", "tiff", "avif",
];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedFile {
    stored_name: String,
    original_name: String,
    size: u64,
    kind: &'static str,
}

fn files_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|_| "ATLAS's data folder could not be found.".to_string())?
        .join("files");
    fs::create_dir_all(&dir).map_err(|_| "The files folder could not be made.".to_string())?;
    Ok(dir)
}

/// The path of a stored file, refusing anything that is not a plain name.
fn stored_path(app: &AppHandle, stored_name: &str) -> Result<PathBuf, String> {
    let plain = !stored_name.is_empty()
        && !stored_name.starts_with('.')
        && stored_name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.');
    if !plain {
        return Err("That file is not one of ATLAS's.".to_string());
    }
    Ok(files_dir(app)?.join(stored_name))
}

fn extension_of(name: &str) -> Option<String> {
    let extension = name.rsplit_once('.')?.1.to_ascii_lowercase();
    let usable = !extension.is_empty()
        && extension.len() <= 10
        && extension.chars().all(|c| c.is_ascii_alphanumeric());
    usable.then_some(extension)
}

fn kind_of(extension: Option<&str>) -> &'static str {
    match extension {
        Some("pdf") => "pdf",
        Some(ext) if IMAGE_EXTENSIONS.contains(&ext) => "image",
        _ => "other",
    }
}

/// Shows the file chooser and copies every file picked into the files
/// folder. Picking nothing returns nothing.
#[tauri::command]
pub async fn files_pick(app: AppHandle) -> Result<Vec<ImportedFile>, String> {
    let Some(picked) = app.dialog().file().blocking_pick_files() else {
        return Ok(Vec::new());
    };
    let dir = files_dir(&app)?;
    let mut imported = Vec::new();
    for choice in picked {
        let source = choice
            .into_path()
            .map_err(|_| "That file could not be read.".to_string())?;
        let original_name = source
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_else(|| "File".to_string());
        let extension = extension_of(&original_name);
        let stored_name = match &extension {
            Some(ext) => format!("{}.{ext}", uuid::Uuid::new_v4()),
            None => uuid::Uuid::new_v4().to_string(),
        };
        let destination = dir.join(&stored_name);
        let size = fs::copy(&source, &destination)
            .map_err(|_| format!("“{original_name}” could not be copied into ATLAS."))?;
        // The copy keeps the original's date; mark it as new so the clean-up
        // of unused files leaves it alone while its document is saved.
        let _ = fs::File::options()
            .write(true)
            .open(&destination)
            .and_then(|file| file.set_modified(SystemTime::now()));
        imported.push(ImportedFile {
            stored_name,
            original_name,
            size,
            kind: kind_of(extension.as_deref()),
        });
    }
    Ok(imported)
}

/// Where a stored file is, for the web view to show it through the asset
/// protocol, which may read only the files folder.
#[tauri::command]
pub fn files_path(app: AppHandle, stored_name: String) -> Result<String, String> {
    Ok(stored_path(&app, &stored_name)?
        .to_string_lossy()
        .into_owned())
}

/// Opens a stored file in the app the Mac opens it with.
#[tauri::command]
pub fn files_open(app: AppHandle, stored_name: String) -> Result<(), String> {
    let path = stored_path(&app, &stored_name)?;
    if !path.is_file() {
        return Err("That file is missing from ATLAS's files folder.".to_string());
    }
    Command::new("open")
        .arg(path)
        .status()
        .map_err(|_| "The file could not be opened.".to_string())
        .and_then(|status| {
            if status.success() {
                Ok(())
            } else {
                Err("No app on this Mac opens that file.".to_string())
            }
        })
}

/// Removes stored files that no document uses any more, leaving recent ones.
#[tauri::command]
pub fn files_remove_unused(app: AppHandle, keep: Vec<String>) -> Result<(), String> {
    let dir = files_dir(&app)?;
    let entries =
        fs::read_dir(&dir).map_err(|_| "The files folder could not be read.".to_string())?;
    let now = SystemTime::now();
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if keep.contains(&name) {
            continue;
        }
        let recent = entry
            .metadata()
            .and_then(|meta| meta.modified())
            .map(|modified| now.duration_since(modified).unwrap_or_default() < UNUSED_GRACE)
            .unwrap_or(true);
        if !recent && entry.path().is_file() {
            // One that cannot be removed now is tried again next time.
            let _ = fs::remove_file(entry.path());
        }
    }
    Ok(())
}
