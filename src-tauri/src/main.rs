// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod hardware;
mod ollama;
mod software;

use hardware::HardwareSnapshot;

#[tauri::command]
fn get_hardware() -> HardwareSnapshot {
    hardware::detect()
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_hardware,
            ollama::ollama_status,
            ollama::ollama_pull,
            ollama::open_external,
            ollama::open_terminal_run,
            software::get_software
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
