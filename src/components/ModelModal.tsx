import { useEffect, useRef, useState } from "react";
import type { RatedModel } from "../types";
import { checkOllamaStatus, openExternal, openTerminalRun, pullOllamaModel, type PullProgress } from "../ollama";

const CATEGORY_LABEL: Record<string, string> = {
  "Text (LLM)": "Texto",
  "Image Generation": "Imagen",
};

const TIER_LABEL: Record<string, string> = {
  RUNS_GREAT: "Funciona excelente",
  RUNS_WELL: "Funciona bien",
  DECENT_SLOW: "Lento (CPU)",
  TIGHT_FIT: "Ajustado",
  TOO_HEAVY: "Demasiado pesado",
};

type DownloadState =
  | { phase: "idle" }
  | { phase: "checking" }
  | { phase: "offline" }
  | { phase: "downloading"; status: string; completed: number; total: number }
  | { phase: "done" }
  | { phase: "error"; message: string };

export default function ModelModal({ model, onClose }: { model: RatedModel; onClose: () => void }) {
  const [dl, setDl] = useState<DownloadState>({ phase: "idle" });
  const [copied, setCopied] = useState(false);
  const [terminalError, setTerminalError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const runCommand = model.ollama_tag ? `ollama run ${model.ollama_tag}` : "";

  const startDownload = async () => {
    if (!model.ollama_tag) return;
    setDl({ phase: "checking" });
    const online = await checkOllamaStatus();
    if (!online) {
      setDl({ phase: "offline" });
      return;
    }
    setDl({ phase: "downloading", status: "Iniciando…", completed: 0, total: 0 });
    try {
      await pullOllamaModel(model.ollama_tag, (p: PullProgress) => {
        setDl({ phase: "downloading", status: p.status, completed: p.completed, total: p.total });
      });
      setDl({ phase: "done" });
    } catch (e) {
      setDl({ phase: "error", message: String((e as Error)?.message ?? e) });
    }
  };

  const copyCommand = async () => {
    try {
      await navigator.clipboard.writeText(runCommand);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // portapapeles no disponible: el comando ya está visible para copiarlo a mano
    }
  };

  const runInTerminal = async () => {
    if (!model.ollama_tag) return;
    setTerminalError(null);
    try {
      await openTerminalRun(model.ollama_tag);
    } catch (e) {
      setTerminalError(String((e as Error)?.message ?? e));
      copyCommand();
    }
  };

  const pct = dl.phase === "downloading" && dl.total > 0 ? Math.round((dl.completed / dl.total) * 100) : null;

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-card" ref={dialogRef} role="dialog" aria-modal="true" aria-label={model.name}>
        <div className="modal-head">
          <div>
            <p className="modal-eyebrow">{model.provider}</p>
            <h2 className="modal-title">{model.name}</h2>
          </div>
          <button className="modal-close" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>

        <div className="modal-tags">
          <span className={`modal-tier-dot tier-dot--${model.status.toLowerCase()}`} />
          <span className="modal-tier-label">{TIER_LABEL[model.status]}</span>
          <span className="modal-sep" />
          <span className="model-row-tag">{CATEGORY_LABEL[model.category] ?? model.category}</span>
          {model.recommended && <span className="model-row-tag model-row-tag--pick">Recomendado</span>}
        </div>

        <p className="modal-description">{model.description}</p>

        <div className="modal-specs">
          <div className="modal-spec">
            <span className="model-row-spec-label">Parámetros</span>
            <span className="model-row-spec-value">{model.params}</span>
          </div>
          <div className="modal-spec">
            <span className="model-row-spec-label">Contexto</span>
            <span className="model-row-spec-value">{model.context}</span>
          </div>
          <div className="modal-spec">
            <span className="model-row-spec-label">VRAM/RAM necesaria</span>
            <span className={`model-row-spec-value model-meter-readout--${model.status.toLowerCase()}`}>
              {model.vram_needed}GB
            </span>
          </div>
        </div>

        <p className="modal-details">{model.details}</p>
        {model.os_tip && <p className="modal-tip">{model.os_tip}</p>}
        {model.disk_warning && (
          <p className="modal-tip model-row-tip--warn">
            Necesitas ~{model.vram_needed}GB libres en disco para descargarlo.
          </p>
        )}

        <div className="modal-download">
          {model.ollama_tag ? (
            <>
              <div className="modal-download-row">
                <button
                  className="modal-btn modal-btn--primary"
                  onClick={startDownload}
                  disabled={dl.phase === "checking" || dl.phase === "downloading" || dl.phase === "done"}
                >
                  {dl.phase === "done"
                    ? "Descargado"
                    : dl.phase === "downloading"
                      ? "Descargando…"
                      : dl.phase === "checking"
                        ? "Comprobando Ollama…"
                        : "Descargar con Ollama"}
                </button>
                <button className="modal-btn" onClick={runInTerminal}>
                  Abrir en terminal
                </button>
                <button className="modal-btn" onClick={copyCommand}>
                  {copied ? "Copiado ✓" : "Copiar comando"}
                </button>
              </div>
              <code className="modal-command">{runCommand}</code>
              {terminalError && (
                <p className="modal-note modal-note--warn">
                  No pude abrir una terminal ({terminalError}). Copié el comando al portapapeles.
                </p>
              )}

              {dl.phase === "downloading" && (
                <div className="modal-progress">
                  <div className="modal-progress-track">
                    <div className="modal-progress-fill" style={{ width: `${pct ?? 6}%` }} />
                  </div>
                  <span className="modal-progress-label">
                    {dl.status}
                    {pct !== null ? ` · ${pct}%` : ""}
                  </span>
                </div>
              )}
              {dl.phase === "offline" && (
                <p className="modal-note modal-note--warn">
                  No detecto Ollama corriendo en este equipo (localhost:11434). Instálalo y ábrelo, luego volvé a
                  intentar.{" "}
                  <button className="modal-link" onClick={() => openExternal("https://ollama.com/download")}>
                    Abrir página de descarga de Ollama
                  </button>
                </p>
              )}
              {dl.phase === "error" && <p className="modal-note modal-note--warn">Error: {dl.message}</p>}
              {dl.phase === "done" && <p className="modal-note modal-note--ok">Modelo descargado correctamente.</p>}
            </>
          ) : model.download_url ? (
            <button className="modal-btn modal-btn--primary" onClick={() => openExternal(model.download_url!)}>
              Abrir página de descarga
            </button>
          ) : (
            <p className="modal-note">Este modelo no tiene una fuente de descarga directa registrada.</p>
          )}
        </div>
      </div>
    </div>
  );
}
