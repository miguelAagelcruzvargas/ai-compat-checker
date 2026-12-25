import type { GpuInfo, HardwareSnapshot, ModelRecord, RatedModel, Tier } from "./types";

export const TIER_LABELS: Record<Tier, string> = {
  RUNS_GREAT: "Funciona excelente",
  RUNS_WELL: "Funciona bien",
  DECENT_SLOW: "Lento (CPU)",
  TIGHT_FIT: "Ajustado",
  TOO_HEAVY: "Demasiado pesado",
};

export const TIER_ORDER: Tier[] = ["RUNS_GREAT", "RUNS_WELL", "DECENT_SLOW", "TIGHT_FIT", "TOO_HEAVY"];

export type UseCase = "all" | "chat" | "code" | "writing" | "analysis" | "translation" | "images" | "vision" | "rag";

export const USE_CASE_LABELS: Record<UseCase, string> = {
  all: "Todo uso",
  chat: "Chat general",
  code: "Código",
  writing: "Escritura",
  analysis: "Análisis",
  translation: "Traducción",
  images: "Imágenes",
  vision: "Visión",
  rag: "RAG / búsqueda",
};

const USE_CASE_BOOST: Partial<Record<UseCase, string[]>> = {
  code: ["deepseek-coder", "qwen2.5-coder", "granite-code"],
  writing: ["yi", "gemma", "mistral", "qwen"],
  analysis: ["deepseek-r1", "phi", "mixtral", "glm"],
  translation: ["qwen", "llama"],
  vision: ["llava", "qwen3-vl"],
  rag: ["nomic-embed-text"],
};

const TIER_SORT_ORDER: Record<Tier, number> = {
  RUNS_GREAT: 0,
  RUNS_WELL: 1,
  DECENT_SLOW: 2,
  TIGHT_FIT: 3,
  TOO_HEAVY: 4,
};

/** Reordena por relevancia al caso de uso elegido, sin ocultar ningún modelo. */
export function rankByUseCase(models: RatedModel[], useCase: UseCase): RatedModel[] {
  if (useCase === "all" || useCase === "images") return models;
  const boostNames = USE_CASE_BOOST[useCase] ?? [];
  const sortKey = (m: RatedModel): [number, number, number] => {
    const nameLower = `${m.name} ${m.ollama_tag ?? ""}`.toLowerCase();
    const isBoost = boostNames.some((b) => nameLower.includes(b)) ? 1 : 0;
    return [-isBoost, TIER_SORT_ORDER[m.status], -m.vram_q4];
  };
  return [...models].sort((a, b) => {
    const ka = sortKey(a);
    const kb = sortKey(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] - kb[i];
    return 0;
  });
}

const MAC_RAM_BUFFER_GREAT = 4.0;
const MAC_RAM_BUFFER_WELL = 2.0;
const WIN_VRAM_BUFFER_GREAT = 1.0;
const WIN_VRAM_MULTIPLIER_WELL = 0.7;
const WIN_RAM_BUFFER_GPU_WELL = 4.0;
const CPU_RAM_BUFFER_DECENT = 6.0;
const CPU_RAM_BUFFER_TIGHT = 2.0;
const OS_RAM_PENALTY: Record<string, number> = { Windows: 1.5, Linux: -1.5, Darwin: 0 };

const QUANT_MULTIPLIERS: Record<string, number> = {
  Q2_K: 0.64,
  Q4_K_M: 1.0,
  Q8_0: 1.55,
  FP16: 3.63,
};

function parseParamsBillion(params: string): number {
  const m = params.match(/([0-9.]+)\s*(?:Billion|B)/i);
  return m ? parseFloat(m[1]) : 8.0;
}

function bestGpu(gpus: GpuInfo[]): GpuInfo | null {
  if (gpus.length === 0) return null;
  return gpus.reduce((best, g) => (g.vram > best.vram ? g : best), gpus[0]);
}

function evaluateAppleSilicon(vramNeeded: number, totalRam: number): [Tier, string] {
  if (totalRam >= vramNeeded + MAC_RAM_BUFFER_GREAT) {
    return ["RUNS_GREAT", `Carga completa en memoria unificada (${vramNeeded}GB req, ${totalRam}GB total). Muy rápido.`];
  }
  if (totalRam >= vramNeeded + MAC_RAM_BUFFER_WELL) {
    return ["RUNS_WELL", "Cabe en memoria unificada, pero dejará poco espacio para macOS y otras apps."];
  }
  if (totalRam >= vramNeeded) {
    return ["TIGHT_FIT", "Al límite de la memoria unificada. Provocará swapping y ralentizará el Mac."];
  }
  return ["TOO_HEAVY", `Requiere ${vramNeeded}GB. Tu Mac de ${totalRam}GB no tiene memoria suficiente.`];
}

function evaluateDiscreteGpu(
  vramNeeded: number,
  ramNeededAdjusted: number,
  maxVram: number,
  totalRam: number,
  gpuVendor: string,
): [Tier, string] {
  if (maxVram >= vramNeeded + WIN_VRAM_BUFFER_GREAT) {
    return ["RUNS_GREAT", `Se ejecuta 100% en la GPU (${gpuVendor}) usando ${vramNeeded}GB de VRAM.`];
  }
  if (maxVram >= vramNeeded * WIN_VRAM_MULTIPLIER_WELL && totalRam >= ramNeededAdjusted + WIN_RAM_BUFFER_GPU_WELL) {
    return ["RUNS_WELL", `GPU VRAM (${maxVram}GB) comparte carga con la RAM. Funcionamiento fluido.`];
  }
  if (totalRam >= ramNeededAdjusted + CPU_RAM_BUFFER_DECENT) {
    return ["DECENT_SLOW", "VRAM insuficiente. Se apoyará fuertemente en CPU/RAM. Será lento."];
  }
  if (totalRam >= ramNeededAdjusted + CPU_RAM_BUFFER_TIGHT) {
    return ["TIGHT_FIT", "Cabe en la RAM pero de forma muy ajustada. Riesgo de cuelgues del sistema operativo."];
  }
  return ["TOO_HEAVY", `Demasiado pesado. Requiere ~${Math.round(ramNeededAdjusted * 10) / 10}GB libres (ajustado por SO).`];
}

function evaluateCpuOnly(ramNeededAdjusted: number, totalRam: number, systemOs: string): [Tier, string] {
  if (totalRam >= ramNeededAdjusted + CPU_RAM_BUFFER_DECENT) {
    return ["DECENT_SLOW", "Sin GPU dedicada. Correrá en CPU. Funcional pero a baja velocidad."];
  }
  if (totalRam >= ramNeededAdjusted + CPU_RAM_BUFFER_TIGHT) {
    return ["TIGHT_FIT", `Ajustado al límite de la RAM. El sistema ${systemOs} podría congelarse temporalmente.`];
  }
  return ["TOO_HEAVY", `Falta memoria RAM. Requiere ~${Math.round(ramNeededAdjusted * 10) / 10}GB para operar estable en CPU.`];
}

function buildOsTip(
  category: string,
  systemOs: string,
  gpuVendor: string,
  isAppleSilicon: boolean,
  hasDiscreteGpu: boolean,
): string {
  if (category === "Image Generation") {
    if (gpuVendor === "NVIDIA" && (systemOs === "Windows" || systemOs === "Linux")) {
      return "CUDA ofrece el rendimiento óptimo y nativo para este modelo.";
    }
    if (gpuVendor === "AMD" && systemOs === "Windows") {
      return "En Windows (DirectML), AMD puede ser lento generando imágenes. Linux (ROCm) es mucho más rápido.";
    }
    if (gpuVendor === "AMD" && systemOs === "Linux") {
      return "Excelente rendimiento nativo en Linux usando la arquitectura ROCm de AMD.";
    }
    if (systemOs === "Darwin" && isAppleSilicon) {
      return "Optimizado nativamente en Mac usando CoreML/Metal.";
    }
  } else if (category === "Text (LLM)") {
    if (gpuVendor === "AMD" && systemOs === "Windows") {
      return "Ollama usará Vulkan para tu gráfica AMD. Funciona bien, pero en Linux tendrías mayor velocidad.";
    }
    if (gpuVendor === "NVIDIA" && systemOs === "Linux") {
      return "La combinación Linux + NVIDIA ofrece la menor latencia posible para LLMs locales.";
    }
    if (systemOs === "Windows" && !hasDiscreteGpu) {
      return "Windows consume mucha RAM en segundo plano. Cierra apps pesadas para liberar CPU/RAM.";
    }
    if (systemOs === "Darwin" && isAppleSilicon) {
      return "Ollama aprovecha el framework MLX/Metal de Apple. Rendimiento espectacular y silencioso.";
    }
  }
  return "";
}

export interface EvaluateOptions {
  quantization?: keyof typeof QUANT_MULTIPLIERS;
  contextSize?: number;
  freeDiskGb?: number;
}

export function evaluateCompatibility(
  hw: HardwareSnapshot,
  models: ModelRecord[],
  opts: EvaluateOptions = {},
): RatedModel[] {
  const quantization = opts.quantization ?? "Q4_K_M";
  const contextSize = opts.contextSize ?? 8;
  const freeDisk = opts.freeDiskGb ?? hw.free_disk;

  const totalRam = hw.ram;
  const gpu = bestGpu(hw.gpus);
  const maxVram = gpu?.vram ?? 0;
  const gpuVendor = gpu?.vendor ?? "Other";
  const hasDiscreteGpu = ["NVIDIA", "AMD", "Apple"].includes(gpuVendor) && maxVram > 1.0;
  const osPenalty = OS_RAM_PENALTY[hw.os] ?? 0;
  const quantMult = QUANT_MULTIPLIERS[quantization] ?? 1.0;

  const rated: RatedModel[] = models.map((record) => {
    const paramsB = parseParamsBillion(record.params);
    const contextDeltaK = Math.max(0, contextSize - 8);
    const kvCacheOverhead =
      record.category === "Text (LLM)" ? (contextDeltaK / 8.0) * (paramsB * 0.08) : 0;

    const vramNeeded = Math.round((record.vram_q4 * quantMult + kvCacheOverhead) * 10) / 10;
    const ramNeeded = Math.round((record.ram_q4 * quantMult + kvCacheOverhead) * 10) / 10;
    const adjustedRam = ramNeeded + osPenalty;

    let status: Tier;
    let details: string;
    if (hw.is_apple_silicon) {
      [status, details] = evaluateAppleSilicon(vramNeeded, totalRam);
    } else if (hasDiscreteGpu) {
      [status, details] = evaluateDiscreteGpu(vramNeeded, adjustedRam, maxVram, totalRam, gpuVendor);
    } else {
      [status, details] = evaluateCpuOnly(adjustedRam, totalRam, hw.os);
    }

    const diskNeeded = vramNeeded;
    const diskWarning = freeDisk < diskNeeded;

    const osTip = buildOsTip(record.category, hw.os, gpuVendor, hw.is_apple_silicon, hasDiscreteGpu);

    const referenceCapacity = hw.is_apple_silicon ? totalRam : hasDiscreteGpu ? maxVram : totalRam;
    const capacityRatio = referenceCapacity > 0 ? vramNeeded / referenceCapacity : 1;

    return {
      ...record,
      vram_needed: vramNeeded,
      ram_needed: ramNeeded,
      capacity_ratio: capacityRatio,
      status,
      details,
      os_tip: osTip,
      recommended: false,
      disk_warning: diskWarning,
    };
  });

  markRecommended(rated);
  return rated;
}

function markRecommended(rated: RatedModel[]): void {
  const goodTiers: Tier[] = ["RUNS_GREAT", "RUNS_WELL"];
  const fallbackTiers: Tier[] = ["DECENT_SLOW", "TIGHT_FIT"];

  function bestTier(pool: RatedModel[]): RatedModel[] {
    for (const tiers of [goodTiers, fallbackTiers]) {
      const subset = pool.filter((m) => tiers.includes(m.status));
      if (subset.length > 0) return subset;
    }
    return [];
  }

  for (const category of ["Text (LLM)", "Image Generation"] as const) {
    const pool = rated.filter((m) => m.category === category);
    const best = bestTier(pool).sort((a, b) => b.vram_needed - a.vram_needed);
    for (const m of best.slice(0, 2)) m.recommended = true;
  }
}
