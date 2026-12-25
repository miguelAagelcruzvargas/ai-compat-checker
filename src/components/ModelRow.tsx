import type { RatedModel } from "../types";

const CATEGORY_LABEL: Record<string, string> = {
  "Text (LLM)": "Texto",
  "Image Generation": "Imagen",
};

export default function ModelRow({
  model,
  hideDetails,
  hideTip,
  onClick,
}: {
  model: RatedModel;
  hideDetails?: boolean;
  hideTip?: boolean;
  onClick?: () => void;
}) {
  const fillPct = Math.min(1, Math.max(0, model.capacity_ratio)) * 100;
  const overCapacity = model.capacity_ratio > 1;
  const tierClass = `model-meter-fill--${model.status.toLowerCase()}`;

  return (
    <div
      className={`model-row model-row--${model.status.toLowerCase()}${onClick ? " model-row--clickable" : ""}`}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={(e) => {
        if (onClick && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onClick();
        }
      }}
    >
      <div className="model-row-top">
        <div className="model-row-heading">
          <span className="model-row-name">{model.name}</span>
          <span className="model-row-tags">
            <span className="model-row-tag">{CATEGORY_LABEL[model.category] ?? model.category}</span>
            {model.recommended && <span className="model-row-tag model-row-tag--pick">Recomendado</span>}
          </span>
        </div>
        <div className="model-row-specs">
          <div className="model-row-spec">
            <span className="model-row-spec-label">Parámetros</span>
            <span className="model-row-spec-value">{model.params}</span>
          </div>
          <div className="model-row-spec">
            <span className="model-row-spec-label">Contexto</span>
            <span className="model-row-spec-value">{model.context}</span>
          </div>
        </div>
      </div>

      <div className="model-meter">
        <div className="model-meter-track">
          <div className={`model-meter-fill ${tierClass}`} style={{ width: `${fillPct}%` }} />
        </div>
        <span className={`model-meter-readout model-meter-readout--${model.status.toLowerCase()}`}>
          {model.vram_needed}GB{overCapacity ? " ⚠" : ""}
        </span>
      </div>

      {!hideDetails && <p className="model-row-details">{model.details}</p>}
      {!hideTip && model.os_tip && <p className="model-row-tip">{model.os_tip}</p>}
      {model.disk_warning && (
        <p className="model-row-tip model-row-tip--warn">
          Necesitas ~{model.vram_needed}GB libres en disco para descargarlo.
        </p>
      )}
    </div>
  );
}
