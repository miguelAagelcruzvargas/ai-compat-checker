use crate::hardware::{run, which};
use serde::Serialize;

#[derive(Serialize, Debug)]
pub struct SoftwareSnapshot {
    pub cuda_available: bool,
    pub cuda_driver_version: Option<String>,
    pub cuda_toolkit_version: Option<String>,
    pub rocm_available: bool,
    pub rocm_version: Option<String>,
    pub compilers: Vec<String>,
}

fn nvcc_version() -> Option<String> {
    let out = run("nvcc", &["--version"])?;
    // Ejemplo real: "...release 12.4, V12.4.99..."
    let marker = "release ";
    let idx = out.find(marker)?;
    let rest = &out[idx + marker.len()..];
    let end = rest.find(['\n', ',']).unwrap_or(rest.len());
    Some(rest[..end].trim().to_string())
}

fn rocm_version() -> Option<String> {
    #[cfg(target_os = "linux")]
    {
        if let Ok(v) = std::fs::read_to_string("/opt/rocm/.info/version") {
            let v = v.trim();
            if !v.is_empty() {
                return Some(v.to_string());
            }
        }
    }
    run("rocminfo", &["--version"]).or_else(|| run("rocm-smi", &["--version"]))
}

fn rocm_available() -> bool {
    #[cfg(target_os = "linux")]
    {
        if std::path::Path::new("/opt/rocm").exists() {
            return true;
        }
    }
    which("rocminfo") || which("rocm-smi")
}

fn detect_compilers() -> Vec<String> {
    let candidates: &[&str] = if cfg!(target_os = "windows") {
        &["cl", "gcc", "clang"]
    } else {
        &["gcc", "clang", "cc"]
    };
    candidates.iter().filter(|c| which(c)).map(|c| c.to_string()).collect()
}

#[tauri::command]
pub fn get_software() -> SoftwareSnapshot {
    let cuda_driver_version = run("nvidia-smi", &["--query-gpu=driver_version", "--format=csv,noheader"]);
    SoftwareSnapshot {
        cuda_available: cuda_driver_version.is_some(),
        cuda_driver_version,
        cuda_toolkit_version: nvcc_version(),
        rocm_available: rocm_available(),
        rocm_version: rocm_version(),
        compilers: detect_compilers(),
    }
}
