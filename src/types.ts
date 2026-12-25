export interface GpuInfo {
  name: string;
  vram: number;
  vendor: "NVIDIA" | "AMD" | "Intel" | "Apple" | "Other";
  unified: boolean;
  data_source: string;
  driver_version: string | null;
}

export interface HardwareSnapshot {
  os: "Windows" | "Linux" | "Darwin";
  os_pretty: string;
  arch: string;
  cpu_name: string;
  cores: number;
  threads: number;
  has_avx2: boolean;
  ram: number;
  ram_installed: number;
  is_apple_silicon: boolean;
  free_disk: number;
  gpus: GpuInfo[];
}

export interface SoftwareSnapshot {
  cuda_available: boolean;
  cuda_driver_version: string | null;
  cuda_toolkit_version: string | null;
  rocm_available: boolean;
  rocm_version: string | null;
  compilers: string[];
}

export type ModelCategory = "Text (LLM)" | "Image Generation";

export interface ModelRecord {
  id: string;
  name: string;
  category: ModelCategory;
  params: string;
  context: string;
  vram_q4: number;
  ram_q4: number;
  description: string;
  provider: string;
  ollama_tag?: string;
  download_url?: string;
  use_cases: string[];
}

export type Tier = "RUNS_GREAT" | "RUNS_WELL" | "DECENT_SLOW" | "TIGHT_FIT" | "TOO_HEAVY";

export interface RatedModel extends ModelRecord {
  vram_needed: number;
  ram_needed: number;
  status: Tier;
  details: string;
  os_tip: string;
  recommended: boolean;
  disk_warning: boolean;
  /** vram_needed as a fraction of whichever capacity the engine judged it against (0–1+). */
  capacity_ratio: number;
}
