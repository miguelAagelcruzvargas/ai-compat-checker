import type { HardwareSnapshot } from "./types";

// Used only in the plain browser (no Tauri bridge) so the UI has something
// to render while iterating outside the native app.
export const MOCK_HARDWARE: HardwareSnapshot = {
  os: "Linux",
  os_pretty: "Ubuntu 24.04.1 LTS",
  arch: "x86_64",
  cpu_name: "AMD Ryzen 7 5800X 8-Core Processor",
  cores: 8,
  threads: 16,
  has_avx2: true,
  ram: 32.0,
  ram_installed: 32.0,
  is_apple_silicon: false,
  free_disk: 180.4,
  gpus: [
    {
      name: "NVIDIA GeForce RTX 3070",
      vram: 8.0,
      vendor: "NVIDIA",
      unified: false,
      data_source: "nvidia-smi",
      driver_version: "550.120",
    },
  ],
};
