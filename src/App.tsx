import { useEffect, useMemo, useState } from "react";
import HardwarePanel from "./components/HardwarePanel";
import HeroVerdict from "./components/HeroVerdict";
import RecommendedPick from "./components/RecommendedPick";
import ModelList from "./components/ModelList";
import ModelModal from "./components/ModelModal";
import { evaluateCompatibility, rankByUseCase, TIER_LABELS, USE_CASE_LABELS, type UseCase } from "./compat";
import rawModels from "./data/models.json";
import { MOCK_HARDWARE } from "./mockHardware";
import { readSoftware } from "./software";
import type { HardwareSnapshot, ModelCategory, ModelRecord, RatedModel, SoftwareSnapshot } from "./types";
import "./components.css";

const models = rawModels as ModelRecord[];
const isTauri = "__TAURI_INTERNALS__" in window;

type CategoryFilter = "all" | ModelCategory;
type Quantization = "Q2_K" | "Q4_K_M" | "Q8_0" | "FP16";

const CATEGORY_TABS: { key: CategoryFilter; label: string }[] = [
  { key: "all", label: "Todos" },
  { key: "Text (LLM)", label: "Texto (LLM)" },
  { key: "Image Generation", label: "Imagen" },
];

const QUANT_OPTIONS: { key: Quantization; label: string }[] = [
  { key: "Q2_K", label: "Q2_K · más ligero" },
  { key: "Q4_K_M", label: "Q4_K_M · recomendado" },
  { key: "Q8_0", label: "Q8_0 · alta calidad" },
  { key: "FP16", label: "FP16 · sin pérdida" },
];

const CONTEXT_OPTIONS: { key: number; label: string }[] = [
  { key: 8, label: "8K contexto" },
  { key: 16, label: "16K contexto" },
  { key: 32, label: "32K contexto" },
  { key: 64, label: "64K contexto" },
  { key: 128, label: "128K contexto" },
];

const USE_CASE_OPTIONS: { key: UseCase; label: string }[] = (
  ["all", "chat", "code", "writing", "analysis", "translation", "images", "vision", "rag"] as UseCase[]
).map((key) => ({ key, label: USE_CASE_LABELS[key] }));

async function readHardware(): Promise<HardwareSnapshot> {
  if (!isTauri) return MOCK_HARDWARE;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<HardwareSnapshot>("get_hardware");
}

export default function App() {
  const [hw, setHw] = useState<HardwareSnapshot | null>(null);
  const [sw, setSw] = useState<SoftwareSnapshot | null>(null);
  const [scanning, setScanning] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [quant, setQuant] = useState<Quantization>("Q4_K_M");
  const [contextSize, setContextSize] = useState<number>(8);
  const [useCase, setUseCase] = useState<UseCase>("all");
  const [search, setSearch] = useState("");
  const [selectedModel, setSelectedModel] = useState<RatedModel | null>(null);
  const [reportCopied, setReportCopied] = useState(false);

  const scan = () => {
    setScanning(true);
    setError(null);
    readHardware()
      .then(setHw)
      .catch((e) => setError(String(e?.message ?? e)))
      .finally(() => setScanning(false));
    readSoftware()
      .then(setSw)
      .catch(() => setSw(null));
  };

  useEffect(scan, []);

  // Base completa, sin filtros de categoría/uso/búsqueda: el puntaje del hero y
  // la recomendación automática deben reflejar siempre todo el catálogo, no lo
  // que el usuario esté buscando o filtrando en ese momento.
  const allRated = useMemo(() => {
    if (!hw) return [];
    return evaluateCompatibility(hw, models, { quantization: quant, contextSize });
  }, [hw, quant, contextSize]);

  const rated = useMemo(() => {
    let evaluated = allRated;

    if (category !== "all") evaluated = evaluated.filter((m) => m.category === category);
    if (useCase !== "all") evaluated = evaluated.filter((m) => m.use_cases?.includes(useCase));

    const q = search.trim().toLowerCase();
    if (q) {
      evaluated = evaluated.filter(
        (m) => m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q) || m.provider.toLowerCase().includes(q),
      );
    }

    return rankByUseCase(evaluated, useCase);
  }, [allRated, category, useCase, search]);

  const copyReport = async () => {
    if (!hw) return;
    const good = allRated.filter((m) => m.status === "RUNS_GREAT" || m.status === "RUNS_WELL").length;
    const gpuLines = hw.gpus.length
      ? hw.gpus.map((g) => `- GPU: ${g.name} (${g.unified ? "memoria compartida" : `${g.vram.toFixed(1)} GB VRAM`})`)
      : ["- GPU: ninguna dedicada"];
    const recommended = allRated.filter((m) => m.recommended);

    const lines = [
      "# Informe de compatibilidad — AI Compat Checker",
      "",
      `- Equipo: ${hw.os_pretty} (${hw.arch})`,
      `- CPU: ${hw.cpu_name} (${hw.cores} núcleos, ${hw.threads} hilos)`,
      `- RAM usable: ${hw.ram.toFixed(1)} GB`,
      ...gpuLines,
      "",
      `${good}/${allRated.length} modelos corren bien o excelente con la cuantización ${quant}.`,
      "",
      "## Recomendados",
      ...recommended.map((m) => `- ${m.name} (${TIER_LABELS[m.status]}, ${m.vram_needed}GB)`),
    ];

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setReportCopied(true);
      setTimeout(() => setReportCopied(false), 2200);
    } catch {
      // portapapeles no disponible: no hay más que hacer aquí
    }
  };

  return (
    <div className="app">
      <header className="app-header">
        <span className="app-brand-mark" />
        <h1>AI Compat Checker</h1>
        <span className="app-tagline">qué puede correr tu PC, sin adivinar</span>
        {hw && (
          <button className="report-btn" onClick={copyReport}>
            {reportCopied ? "Informe copiado ✓" : "Copiar informe"}
          </button>
        )}
      </header>

      {error && <div className="scan-error">No se pudo leer el hardware: {error}</div>}

      {!hw ? (
        <p className="empty-state empty-state--center">Leyendo tu hardware…</p>
      ) : (
        <>
          <HeroVerdict models={allRated} />
          <RecommendedPick models={allRated} onSelect={setSelectedModel} />

          <div className="app-split">
            <HardwarePanel hw={hw} sw={sw} onRescan={scan} scanning={scanning} />

            <main className="app-body">
              <div className="controls">
                <div className="tabs">
                  {CATEGORY_TABS.map((t) => (
                    <button
                      key={t.key}
                      className={`tab${category === t.key ? " tab--active" : ""}`}
                      onClick={() => setCategory(t.key)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <input
                  className="search-input"
                  type="text"
                  placeholder="Buscar por nombre, proveedor o descripción…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <div className="controls controls--selects">
                <label className="quant-select">
                  Uso
                  <select value={useCase} onChange={(e) => setUseCase(e.target.value as UseCase)}>
                    {USE_CASE_OPTIONS.map((u) => (
                      <option key={u.key} value={u.key}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="quant-select">
                  Contexto
                  <select value={contextSize} onChange={(e) => setContextSize(Number(e.target.value))}>
                    {CONTEXT_OPTIONS.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="quant-select">
                  Cuantización
                  <select value={quant} onChange={(e) => setQuant(e.target.value as Quantization)}>
                    {QUANT_OPTIONS.map((q) => (
                      <option key={q.key} value={q.key}>
                        {q.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <ModelList models={rated} onSelectModel={setSelectedModel} />
            </main>
          </div>

          {selectedModel && <ModelModal model={selectedModel} onClose={() => setSelectedModel(null)} />}
        </>
      )}
    </div>
  );
}
