const isTauri = "__TAURI_INTERNALS__" in window;

export interface PullProgress {
  status: string;
  completed: number;
  total: number;
}

export async function checkOllamaStatus(): Promise<boolean> {
  if (!isTauri) return false;
  const { invoke } = await import("@tauri-apps/api/core");
  try {
    return await invoke<boolean>("ollama_status");
  } catch {
    return false;
  }
}

export async function pullOllamaModel(tag: string, onProgress: (p: PullProgress) => void): Promise<void> {
  if (!isTauri) {
    throw new Error("La descarga directa solo funciona en la app de escritorio.");
  }
  const { invoke } = await import("@tauri-apps/api/core");
  const { listen } = await import("@tauri-apps/api/event");

  const unlisten = await listen<PullProgress>("ollama-pull-progress", (e) => onProgress(e.payload));
  try {
    await invoke("ollama_pull", { tag });
  } finally {
    unlisten();
  }
}

export async function openExternal(url: string): Promise<void> {
  if (!isTauri) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("open_external", { url });
}

/** Abre una terminal real del sistema con `ollama run <tag>` ya escrito. Lanza si no hay terminal disponible. */
export async function openTerminalRun(tag: string): Promise<void> {
  if (!isTauri) {
    throw new Error("Esto solo funciona en la app de escritorio.");
  }
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("open_terminal_run", { tag });
}
