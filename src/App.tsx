import { useEffect, useMemo, useState } from "react";
import HardwarePanel from "./components/HardwarePanel";
import HeroVerdict from "./components/HeroVerdict";
import ModelList from "./components/ModelList";
import { evaluateCompatibility } from "./compat";
import rawModels from "./data/models.json";
import { MOCK_HARDWARE } from "./mockHardware";
import type { HardwareSnapshot, ModelCategory, ModelRecord } from "./types";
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

async function readHardware(): Promise<HardwareSnapshot> {
  if (!isTauri) return MOCK_HARDWARE;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<HardwareSnapshot>("get_hardware");
}

export default function App() {
  const [hw, setHw] = useState<HardwareSnapshot | null>(null);
  const [scanning, setScanning] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [quant, setQuant] = useState<Quantization>("Q4_K_M");

  const scan = () => {
    setScanning(true);
    setError(null);
    readHardware()
      .then(setHw)
      .catch((e) => setError(String(e?.message ?? e)))
      .finally(() => setScanning(false));
  };

  useEffect(scan, []);

  const rated = useMemo(() => {
    if (!hw) return [];
    const evaluated = evaluateCompatibility(hw, models, { quantization: quant });
    return category === "all" ? evaluated : evaluated.filter((m) => m.category === category);
  }, [hw, category, quant]);

  return (
    <div className="app">
      <header className="app-header">
        <span className="app-brand-mark" />
        <h1>AI Compat Checker</h1>
        <span className="app-tagline">qué puede correr tu PC, sin adivinar</span>
      </header>

      {error && <div className="scan-error">No se pudo leer el hardware: {error}</div>}

      {!hw ? (
        <p className="empty-state empty-state--center">Leyendo tu hardware…</p>
      ) : (
        <>
          <HeroVerdict models={rated} />

          <div className="app-split">
            <HardwarePanel hw={hw} onRescan={scan} scanning={scanning} />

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

              <ModelList models={rated} />
            </main>
          </div>
        </>
      )}
    </div>
  );
}
