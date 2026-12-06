//! The assistant's connection to Google Gemini (decision 0009).
//!
//! The API key is stored in the Mac's keychain and read only here. The web
//! view can save a key, remove it and ask whether one exists, but it can
//! never read it back: requests to Gemini are made from this side, to one
//! fixed address, with the key added on the way out.

use std::time::Duration;

use keyring::Entry;
use serde_json::Value;

const KEY_SERVICE: &str = "com.konguito06.atlas";
const KEY_ACCOUNT: &str = "gemini-api-key";
/// Gemini's OpenAI-compatible chat endpoint.
const GEMINI_URL: &str = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const REQUEST_TIMEOUT: Duration = Duration::from_secs(90);

fn key_entry() -> Result<Entry, String> {
    Entry::new(KEY_SERVICE, KEY_ACCOUNT)
        .map_err(|_| "The keychain could not be opened.".to_string())
}

fn read_key() -> Result<Option<String>, String> {
    match key_entry()?.get_password() {
        Ok(key) => Ok(Some(key)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(_) => Err("The key could not be read from the keychain.".to_string()),
    }
}

/// Whether a key is saved. The key itself is never returned.
#[tauri::command]
pub fn assistant_has_key() -> Result<bool, String> {
    Ok(read_key()?.is_some())
}

#[tauri::command]
pub fn assistant_save_key(key: String) -> Result<(), String> {
    let key = key.trim();
    if key.is_empty() {
        return Err("Enter a key.".to_string());
    }
    key_entry()?
        .set_password(key)
        .map_err(|_| "The key could not be saved to the keychain.".to_string())
}

#[tauri::command]
pub fn assistant_remove_key() -> Result<(), String> {
    match key_entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err("The key could not be removed from the keychain.".to_string()),
    }
}

/// Sends one chat request to Gemini and returns its JSON answer. Errors are
/// sentences fit to show a person; they never contain the key.
#[tauri::command]
pub async fn assistant_complete(body: Value) -> Result<Value, String> {
    let key =
        read_key()?.ok_or_else(|| "No Gemini key is saved. Add one in Settings.".to_string())?;

    let client = reqwest::Client::builder()
        .timeout(REQUEST_TIMEOUT)
        .build()
        .map_err(|_| "The request to Gemini could not be prepared.".to_string())?;
    let response = client
        .post(GEMINI_URL)
        .bearer_auth(key)
        .json(&body)
        .send()
        .await
        .map_err(|error| {
            if error.is_timeout() {
                "Gemini took too long to answer. Try again.".to_string()
            } else {
                "Gemini could not be reached. Check the internet connection.".to_string()
            }
        })?;

    let status = response.status();
    let payload: Value = response
        .json()
        .await
        .map_err(|_| "Gemini's answer could not be read.".to_string())?;
    if status.is_success() {
        return Ok(payload);
    }

    // Gemini sends its error on its own or as the only item of a list.
    let message = payload["error"]["message"]
        .as_str()
        .or_else(|| payload[0]["error"]["message"].as_str())
        .unwrap_or_default();
    let bad_key = message.contains("API key") || message.contains("API_KEY");
    Err(match status.as_u16() {
        400 | 401 | 403 if bad_key => {
            "Gemini did not accept the key. Check it in Settings.".to_string()
        }
        429 => "Gemini refused the request: the free limit is used up for now, or it is being asked too fast. Try again in a minute.".to_string(),
        _ if !message.is_empty() => format!("Gemini answered with an error: {message}"),
        _ => format!("Gemini answered with an error ({status})."),
    })
}
