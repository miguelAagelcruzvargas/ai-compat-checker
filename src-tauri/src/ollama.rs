use futures_util::StreamExt;
use serde::Serialize;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

const OLLAMA_HOST: &str = "http://127.0.0.1:11434";

fn is_valid_tag(tag: &str) -> bool {
    let mut chars = tag.chars();
    match chars.next() {
        Some(c) if c.is_ascii_alphanumeric() => {}
        _ => return false,
    }
    chars.all(|c| c.is_ascii_alphanumeric() || "_.-:/".contains(c))
}

#[tauri::command]
pub async fn ollama_status() -> bool {
    let client = match reqwest::Client::builder().timeout(Duration::from_millis(1200)).build() {
        Ok(c) => c,
        Err(_) => return false,
    };
    client.get(OLLAMA_HOST).send().await.is_ok()
}

#[derive(Clone, Serialize)]
pub struct PullProgress {
    pub status: String,
    pub completed: u64,
    pub total: u64,
}

#[tauri::command]
pub async fn ollama_pull(app: AppHandle, tag: String) -> Result<(), String> {
    if !is_valid_tag(&tag) {
        return Err(format!("Tag de Ollama inválido: {tag:?}"));
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(60 * 30))
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .post(format!("{OLLAMA_HOST}/api/pull"))
        .json(&serde_json::json!({ "name": tag, "stream": true }))
        .send()
        .await
        .map_err(|e| format!("No se pudo conectar con Ollama en {OLLAMA_HOST}: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Ollama respondió con error HTTP {}", resp.status()));
    }

    let mut stream = resp.bytes_stream();
    let mut buf: Vec<u8> = Vec::new();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| e.to_string())?;
        buf.extend_from_slice(&chunk);
        while let Some(pos) = buf.iter().position(|&b| b == b'\n') {
            let line: Vec<u8> = buf.drain(..=pos).collect();
            let line = &line[..line.len().saturating_sub(1)];
            if line.is_empty() {
                continue;
            }
            let Ok(value) = serde_json::from_slice::<serde_json::Value>(line) else {
                continue;
            };
            if let Some(err) = value.get("error").and_then(|e| e.as_str()) {
                return Err(err.to_string());
            }
            let status = value.get("status").and_then(|s| s.as_str()).unwrap_or("").to_string();
            let completed = value.get("completed").and_then(|c| c.as_u64()).unwrap_or(0);
            let total = value.get("total").and_then(|c| c.as_u64()).unwrap_or(0);
            let _ = app.emit("ollama-pull-progress", PullProgress { status, completed, total });
        }
    }

    Ok(())
}

#[tauri::command]
pub fn open_external(url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Solo se permiten enlaces http(s)".into());
    }

    #[cfg(target_os = "linux")]
    let spawned = std::process::Command::new("xdg-open").arg(&url).spawn();
    #[cfg(target_os = "macos")]
    let spawned = std::process::Command::new("open").arg(&url).spawn();
    #[cfg(target_os = "windows")]
    let spawned = std::process::Command::new("cmd").args(["/C", "start", "", &url]).spawn();

    spawned.map(|_| ()).map_err(|e| e.to_string())
}
