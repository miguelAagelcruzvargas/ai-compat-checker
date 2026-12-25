import { TIER_LABELS, TIER_ORDER } from "../compat";
import type { RatedModel, Tier } from "../types";

export default function HeroVerdict({ models }: { models: RatedModel[] }) {
  const total = models.length;
  const counts = new Map<Tier, number>();
  for (const t of TIER_ORDER) counts.set(t, 0);
  for (const m of models) counts.set(m.status, (counts.get(m.status) ?? 0) + 1);

  const good = (counts.get("RUNS_GREAT") ?? 0) + (counts.get("RUNS_WELL") ?? 0);

  return (
    <section className="hero">
      <div className="hero-score">
        <span className="hero-score-num">{good}</span>
        <span className="hero-score-den">/{total}</span>
      </div>
      <p className="hero-line">
        modelos corren <strong>bien o excelente</strong> en este equipo, con la cuantización elegida
      </p>

      <div className="hero-bar" role="img" aria-label="Distribución de compatibilidad por nivel">
        {TIER_ORDER.map((t) => {
          const n = counts.get(t) ?? 0;
          if (n === 0) return null;
          return (
            <div
              key={t}
              className={`hero-bar-seg hero-bar-seg--${t.toLowerCase()}`}
              style={{ flexGrow: n }}
              title={`${TIER_LABELS[t]}: ${n}`}
            />
          );
        })}
      </div>

      <div className="hero-legend">
        {TIER_ORDER.map((t) => (
          <span className="hero-legend-item" key={t}>
            <span className={`hero-legend-dot hero-legend-dot--${t.toLowerCase()}`} />
            {TIER_LABELS[t]}
            <span className="hero-legend-count">{counts.get(t) ?? 0}</span>
          </span>
        ))}
      </div>
    </section>
  );
}
