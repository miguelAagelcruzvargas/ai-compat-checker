use serde::Serialize;
use std::fs;
use std::process::Command;
use sysinfo::{Disks, System};

#[derive(Serialize, Clone, Debug)]
pub struct GpuInfo {
    pub name: String,
    pub vram: f64,
    pub vendor: String,
    pub unified: bool,
    pub data_source: String,
    pub driver_version: Option<String>,
}

#[derive(Serialize, Debug)]
pub struct HardwareSnapshot {
    pub os: String,
    pub os_pretty: String,
    pub arch: String,
    pub cpu_name: String,
    pub cores: usize,
    pub threads: usize,
    pub has_avx2: bool,
    pub ram: f64,
    pub ram_installed: f64,
    pub is_apple_silicon: bool,
    pub free_disk: f64,
    pub gpus: Vec<GpuInfo>,
}

pub(crate) fn run(cmd: &str, args: &[&str]) -> Option<String> {
    Command::new(cmd)
        .args(args)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty())
}

pub(crate) fn which(cmd: &str) -> bool {
    let finder = if cfg!(target_os = "windows") { "where" } else { "which" };
    run(finder, &[cmd]).is_some()
}

fn bytes_to_gb(bytes: f64) -> f64 {
    (bytes / 1024f64.powi(3) * 10.0).round() / 10.0
}

fn infer_gpu_vendor(name: &str) -> String {
    let n = name.to_uppercase();
    // Checked before the AMD "ATI" keyword: that substring also turns up
    // inside ordinary words such as "Corpor-ATI-on" in lspci output.
    if n.contains("INTEL") {
        "Intel".into()
    } else if n.contains("NVIDIA") {
        "NVIDIA".into()
    } else if n.contains("AMD") || n.contains("RADEON") || n.contains(" ATI ") || n.ends_with("ATI") {
        "AMD".into()
    } else if n.contains("ARC") {
        "Intel".into()
    } else if n.contains("APPLE") {
        "Apple".into()
    } else {
        "Other".into()
    }
}

const AMD_IGPU_KEYWORDS: &[&str] = &[
    "vega", "680m", "780m", "890m", "radeon graphics", "mobile graphics", "gfx",
];

fn is_unified(vendor: &str, vram_gb: f64, name: &str) -> bool {
    match vendor {
        "Apple" => true,
        "Intel" => vram_gb < 1.0,
        "AMD" => {
            let n = name.to_lowercase();
            AMD_IGPU_KEYWORDS.iter().any(|k| n.contains(k))
        }
        _ => false,
    }
}

fn normalize_name(name: &str) -> String {
    name.to_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect()
}

/// Precise NVIDIA VRAM/name via `nvidia-smi`, used to enrich or stand in for
/// whatever the platform-specific enumerator found.
fn nvidia_smi_gpus() -> Vec<GpuInfo> {
    if !which("nvidia-smi") {
        return Vec::new();
    }
    let out = run(
        "nvidia-smi",
        &["--query-gpu=name,memory.total,driver_version", "--format=csv,noheader,nounits"],
    );
    let Some(out) = out else { return Vec::new() };
    out.lines()
        .filter_map(|line| {
            let parts: Vec<&str> = line.split(',').map(|p| p.trim()).collect();
            if parts.len() < 2 {
                return None;
            }
            let vram_mib: f64 = parts[1].parse().ok()?;
            Some(GpuInfo {
                name: parts[0].to_string(),
                vram: (vram_mib / 1024.0 * 10.0).round() / 10.0,
                vendor: "NVIDIA".into(),
                unified: false,
                data_source: "nvidia-smi".into(),
                driver_version: parts.get(2).map(|s| s.to_string()),
            })
        })
        .collect()
}

/// Enrich `gpus` with precise nvidia-smi data for any NVIDIA entry; append
/// unmatched nvidia-smi entries (multi-GPU / compute nodes) at the end.
fn merge_nvidia(gpus: Vec<GpuInfo>, nvidia_pool: Vec<GpuInfo>) -> Vec<GpuInfo> {
    let mut pool = nvidia_pool;
    let mut merged = Vec::with_capacity(gpus.len());

    for mut gpu in gpus {
        if gpu.vendor == "NVIDIA" && !pool.is_empty() {
            let key = normalize_name(&gpu.name);
            let idx = pool
                .iter()
                .position(|g| {
                    let other = normalize_name(&g.name);
                    other.contains(&key) || key.contains(&other)
                })
                .unwrap_or(0);
            let matched = pool.remove(idx);
            gpu.vram = matched.vram;
            gpu.data_source = matched.data_source;
            gpu.driver_version = matched.driver_version;
        }
        merged.push(gpu);
    }
    merged.extend(pool);
    merged
}

fn sort_gpus(mut gpus: Vec<GpuInfo>) -> Vec<GpuInfo> {
    gpus.sort_by(|a, b| {
        let discrete_a = (a.vendor == "NVIDIA" || a.vendor == "AMD") && !a.unified;
        let discrete_b = (b.vendor == "NVIDIA" || b.vendor == "AMD") && !b.unified;
        discrete_b
            .cmp(&discrete_a)
            .then(b.vram.partial_cmp(&a.vram).unwrap_or(std::cmp::Ordering::Equal))
    });
    gpus
}

#[cfg(target_os = "linux")]
mod platform {
    use super::*;

    pub fn os_pretty() -> String {
        if let Ok(text) = fs::read_to_string("/etc/os-release") {
            for line in text.lines() {
                if let Some(v) = line.strip_prefix("PRETTY_NAME=") {
                    return v.trim_matches('"').to_string();
                }
            }
        }
        format!("Linux {}", std::env::consts::ARCH)
    }

    fn pci_gpus() -> Vec<GpuInfo> {
        let Some(out) = run("lspci", &["-D", "-nn"]) else {
            return Vec::new();
        };
        out.lines()
            .filter(|l| {
                l.contains("VGA compatible controller")
                    || l.contains("3D controller")
                    || l.contains("Display controller")
            })
            .filter_map(|line| {
                let name = line.split_once(": ").map(|(_, n)| n.trim())?;
                let vendor = infer_gpu_vendor(name);
                let vram_hint = if name.to_lowercase().contains("arc") { 4.0 } else { 0.0 };
                Some(GpuInfo {
                    name: name.to_string(),
                    vram: 0.0,
                    unified: is_unified(&vendor, vram_hint, name),
                    vendor,
                    data_source: "lspci".into(),
                    driver_version: None,
                })
            })
            .collect()
    }

    /// Maps each AMD card's PCI slot (e.g. "0000:0a:00.0") to its VRAM in GB,
    /// read straight from sysfs since lspci cannot report it.
    fn amd_vram_by_slot() -> std::collections::HashMap<String, f64> {
        let mut map = std::collections::HashMap::new();
        let Ok(entries) = fs::read_dir("/sys/class/drm") else {
            return map;
        };
        for entry in entries.flatten() {
            let fname = entry.file_name();
            let name = fname.to_string_lossy();
            if !name.starts_with("card") || name.contains('-') {
                continue;
            }
            let device_root = entry.path().join("device");
            let vendor_hex = fs::read_to_string(device_root.join("vendor"))
                .unwrap_or_default()
                .trim()
                .to_lowercase();
            if vendor_hex != "0x1002" {
                continue;
            }
            let uevent = fs::read_to_string(device_root.join("uevent")).unwrap_or_default();
            let Some(slot) = uevent
                .lines()
                .find_map(|l| l.strip_prefix("PCI_SLOT_NAME="))
            else {
                continue;
            };
            if let Ok(raw) = fs::read_to_string(device_root.join("mem_info_vram_total")) {
                if let Ok(bytes) = raw.trim().parse::<f64>() {
                    map.insert(slot.to_string(), bytes_to_gb(bytes));
                }
            }
        }
        map
    }

    pub fn gpus() -> Vec<GpuInfo> {
        let mut found = pci_gpus();
        if found.is_empty() {
            return nvidia_smi_gpus();
        }
        let amd_vram = amd_vram_by_slot();
        // lspci doesn't expose the PCI slot in the parsed name, so fall back
        // to filling in the first unfilled AMD entry per discovered VRAM value.
        let mut vram_values: Vec<f64> = amd_vram.values().copied().collect();
        vram_values.sort_by(|a, b| b.partial_cmp(a).unwrap());
        let mut vram_iter = vram_values.into_iter();
        for gpu in found.iter_mut() {
            if gpu.vendor == "AMD" {
                if let Some(v) = vram_iter.next() {
                    gpu.vram = v;
                }
            }
        }
        merge_nvidia(found, nvidia_smi_gpus())
    }

    pub fn free_disk_gb() -> f64 {
        let home = std::env::var("HOME").unwrap_or_else(|_| "/".into());
        let disks = Disks::new_with_refreshed_list();
        let mut best: Option<(usize, u64)> = None;
        for disk in disks.list() {
            let mount = disk.mount_point().to_string_lossy();
            if home.starts_with(mount.as_ref()) && mount.len() > best.map(|(l, _)| l).unwrap_or(0) {
                best = Some((mount.len(), disk.available_space()));
            }
        }
        bytes_to_gb(best.map(|(_, b)| b as f64).unwrap_or(0.0))
    }

    pub fn installed_ram_gb(detected_ram: f64) -> f64 {
        detected_ram
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use super::*;

    pub fn os_pretty() -> String {
        let version = run("sw_vers", &["-productVersion"]).unwrap_or_default();
        let build = run("sw_vers", &["-buildVersion"]).unwrap_or_default();
        if !version.is_empty() && !build.is_empty() {
            format!("macOS {} ({})", version, build)
        } else {
            "macOS".into()
        }
    }

    fn parse_vram_gb(entry: &serde_json::Value) -> f64 {
        for key in ["spdisplays_vram", "spdisplays_vram_shared", "spdisplays_vram_dynamic"] {
            let Some(raw) = entry.get(key).and_then(|v| v.as_str()) else { continue };
            let digits: String = raw.chars().filter(|c| c.is_ascii_digit() || *c == '.').collect();
            let Ok(amount) = digits.parse::<f64>() else { continue };
            let gb = if raw.to_uppercase().contains("MB") { amount / 1024.0 } else { amount };
            return (gb * 10.0).round() / 10.0;
        }
        0.0
    }

    pub fn gpus() -> Vec<GpuInfo> {
        let is_arm = std::env::consts::ARCH == "aarch64";
        let Some(raw) = run("system_profiler", &["SPDisplaysDataType", "-json"]) else {
            return Vec::new();
        };
        let Ok(data) = serde_json::from_str::<serde_json::Value>(&raw) else {
            return Vec::new();
        };
        let Some(entries) = data.get("SPDisplaysDataType").and_then(|v| v.as_array()) else {
            return Vec::new();
        };

        entries
            .iter()
            .map(|entry| {
                let name = entry
                    .get("sppci_model")
                    .or_else(|| entry.get("_name"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("Apple GPU")
                    .to_string();
                let mut vendor = infer_gpu_vendor(&name);
                if vendor == "Other" && is_arm {
                    vendor = "Apple".into();
                }
                let unified = vendor == "Apple" || raw.to_lowercase().contains("shared");
                GpuInfo {
                    name,
                    vram: parse_vram_gb(entry),
                    unified,
                    vendor,
                    data_source: "system_profiler".into(),
                    driver_version: None,
                }
            })
            .collect()
    }

    pub fn free_disk_gb() -> f64 {
        let home = std::env::var("HOME").unwrap_or_else(|_| "/".into());
        let disks = Disks::new_with_refreshed_list();
        let root = disks
            .list()
            .iter()
            .find(|d| d.mount_point().to_string_lossy() == "/")
            .or_else(|| disks.list().first());
        let _ = &home;
        bytes_to_gb(root.map(|d| d.available_space() as f64).unwrap_or(0.0))
    }

    pub fn installed_ram_gb(detected_ram: f64) -> f64 {
        detected_ram
    }
}

#[cfg(target_os = "windows")]
mod platform {
    use super::*;

    fn powershell_json(query: &str) -> Option<serde_json::Value> {
        let out = run(
            "powershell",
            &["-NoProfile", "-Command", &format!("{query} | ConvertTo-Json -Compress")],
        )?;
        serde_json::from_str(&out).ok()
    }

    pub fn os_pretty() -> String {
        powershell_json("Get-CimInstance Win32_OperatingSystem | Select-Object Caption")
            .and_then(|v| v.get("Caption").and_then(|c| c.as_str()).map(str::to_string))
            .unwrap_or_else(|| "Windows".into())
    }

    pub fn gpus() -> Vec<GpuInfo> {
        let Some(value) = powershell_json(
            "Get-CimInstance Win32_VideoController | Select-Object Name,AdapterRAM,DriverVersion",
        ) else {
            return nvidia_smi_gpus();
        };
        let entries: Vec<serde_json::Value> = match value {
            serde_json::Value::Array(a) => a,
            other => vec![other],
        };

        let found: Vec<GpuInfo> = entries
            .iter()
            .filter_map(|e| {
                let name = e.get("Name")?.as_str()?.to_string();
                let vram_bytes = e.get("AdapterRAM").and_then(|v| v.as_f64()).unwrap_or(0.0);
                let vendor = infer_gpu_vendor(&name);
                let vram = bytes_to_gb(vram_bytes);
                let driver_version = e.get("DriverVersion").and_then(|v| v.as_str()).map(str::to_string);
                Some(GpuInfo {
                    unified: is_unified(&vendor, vram, &name),
                    name,
                    vram,
                    vendor,
                    data_source: "WMI".into(),
                    driver_version,
                })
            })
            .collect();

        if found.is_empty() {
            return nvidia_smi_gpus();
        }
        merge_nvidia(found, nvidia_smi_gpus())
    }

    pub fn free_disk_gb() -> f64 {
        let home = std::env::var("USERPROFILE").unwrap_or_else(|_| "C:\\".into());
        let disks = Disks::new_with_refreshed_list();
        let drive_letter = home.chars().next().unwrap_or('C');
        let mount_prefix = format!("{drive_letter}:");
        let disk = disks
            .list()
            .iter()
            .find(|d| d.mount_point().to_string_lossy().starts_with(&mount_prefix))
            .or_else(|| disks.list().first());
        bytes_to_gb(disk.map(|d| d.available_space() as f64).unwrap_or(0.0))
    }

    pub fn installed_ram_gb(detected_ram: f64) -> f64 {
        powershell_json(
            "Get-CimInstance Win32_PhysicalMemory | Measure-Object -Property Capacity -Sum | Select-Object Sum",
        )
        .and_then(|v| v.get("Sum").and_then(|s| s.as_f64()))
        .map(bytes_to_gb)
        .filter(|&v| v > 0.0)
        .unwrap_or(detected_ram)
    }
}

pub fn detect() -> HardwareSnapshot {
    let mut sys = System::new_all();
    sys.refresh_all();

    let os_key = std::env::consts::OS; // "linux" | "macos" | "windows"
    let os = match os_key {
        "macos" => "Darwin",
        "windows" => "Windows",
        _ => "Linux",
    };
    let arch = std::env::consts::ARCH.to_string();
    let is_apple_silicon = os_key == "macos" && arch == "aarch64";

    let cpu_name = sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Unknown CPU".into());

    let cores = sys.physical_core_count().unwrap_or(0);
    let threads = sys.cpus().len();
    let ram = bytes_to_gb(sys.total_memory() as f64);

    #[cfg(target_arch = "x86_64")]
    let has_avx2 = is_x86_feature_detected!("avx2");
    #[cfg(not(target_arch = "x86_64"))]
    let has_avx2 = false;

    let mut gpus = sort_gpus(platform::gpus());
    if gpus.is_empty() {
        gpus.push(GpuInfo {
            name: "Dispositivo gráfico desconocido".into(),
            vram: 0.0,
            vendor: "Other".into(),
            unified: false,
            data_source: "fallback".into(),
            driver_version: None,
        });
    }

    HardwareSnapshot {
        os: os.to_string(),
        os_pretty: platform::os_pretty(),
        arch,
        cpu_name,
        cores,
        threads,
        has_avx2,
        ram,
        ram_installed: platform::installed_ram_gb(ram),
        is_apple_silicon,
        free_disk: platform::free_disk_gb(),
        gpus,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn imprime_lectura_real_de_esta_maquina() {
        println!("{:#?}", detect());
    }
}
