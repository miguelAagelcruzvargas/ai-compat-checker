import type { ModelCategory, RatedModel } from "../types";

const CATEGORY_LABEL: Record<ModelCategory, string> = {
  "Text (LLM)": "Para texto",
  "Image Generation": "Para imágenes",
};

export default function RecommendedPick({
  models,
  onSelect,
}: {
  models: RatedModel[];
  onSelect: (m: RatedModel) => void;
}) {
  const categories: ModelCategory[] = ["Text (LLM)", "Image Generation"];
  const picks = categories
    .map((category) => {
      const inCategory = models.filter((m) => m.category === category && m.recommended);
      if (inCategory.length === 0) return null;
      // markRecommended ya ordena de mayor a menor capacidad dentro del mejor nivel posible.
      return { category, top: inCategory[0] };
    })
    .filter((p): p is { category: ModelCategory; top: RatedModel } => p !== null);

  if (picks.length === 0) return null;

  return (
    <section className="recommend-strip">
      <span className="recommend-strip-label">Según tu hardware, te recomendamos</span>
      <div className="recommend-strip-picks">
        {picks.map(({ category, top }) => (
          <button className="recommend-pick" key={category} onClick={() => onSelect(top)}>
            <span className="recommend-pick-text">
              <span className="recommend-pick-category">{CATEGORY_LABEL[category]}</span>
              <span className="recommend-pick-name">{top.name}</span>
            </span>
            <span className={`recommend-pick-meta model-meter-readout--${top.status.toLowerCase()}`}>
              {top.vram_needed}GB · {top.params}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
