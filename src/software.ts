import type { SoftwareSnapshot } from "./types";

const isTauri = "__TAURI_INTERNALS__" in window;

const MOCK_SOFTWARE: SoftwareSnapshot = {
  cuda_available: true,
  cuda_driver_version: "550.120",
  cuda_toolkit_version: "12.4",
  rocm_available: false,
  rocm_version: null,
  compilers: ["gcc", "clang"],
};

export async function readSoftware(): Promise<SoftwareSnapshot> {
  if (!isTauri) return MOCK_SOFTWARE;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<SoftwareSnapshot>("get_software");
}
