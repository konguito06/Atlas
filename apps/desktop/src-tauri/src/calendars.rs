//! Outside calendars (decision 0011): downloads a calendar's iCal link for
//! the web view, which cannot fetch other sites itself. Only https is used
//! (webcal:// links are https underneath), the answer is capped in size,
//! and the link, which is private, never appears in an error or a log.

use std::time::Duration;

const TIMEOUT: Duration = Duration::from_secs(30);
/// More than any personal calendar needs.
const MAX_BYTES: usize = 15 * 1024 * 1024;

#[tauri::command]
pub async fn calendar_fetch(url: String) -> Result<String, String> {
    let url = url.trim();
    let url = match url.split_once("://") {
        Some((scheme, rest))
            if scheme.eq_ignore_ascii_case("webcal") || scheme.eq_ignore_ascii_case("https") =>
        {
            format!("https://{rest}")
        }
        _ => return Err("The link must start with https:// or webcal://.".to_string()),
    };

    let client = reqwest::Client::builder()
        .timeout(TIMEOUT)
        .build()
        .map_err(|_| "The calendar could not be downloaded.".to_string())?;
    let response = client.get(&url).send().await.map_err(|error| {
        if error.is_timeout() {
            "The calendar took too long to answer.".to_string()
        } else {
            "The calendar could not be reached. Check the internet connection and the link."
                .to_string()
        }
    })?;

    let status = response.status();
    if !status.is_success() {
        return Err(match status.as_u16() {
            401 | 403 | 404 => {
                "The calendar refused the link: it may be wrong, private or reset. Copy it again."
                    .to_string()
            }
            _ => format!("The calendar answered with an error ({status})."),
        });
    }
    if response
        .content_length()
        .is_some_and(|length| length as usize > MAX_BYTES)
    {
        return Err("The calendar is too large to read.".to_string());
    }
    let bytes = response
        .bytes()
        .await
        .map_err(|_| "The calendar could not be downloaded.".to_string())?;
    if bytes.len() > MAX_BYTES {
        return Err("The calendar is too large to read.".to_string());
    }
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}
