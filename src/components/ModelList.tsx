import { useState } from "react";
import { TIER_LABELS, TIER_ORDER } from "../compat";
import type { RatedModel, Tier } from "../types";
import ModelRow from "./ModelRow";
import ModelModal from "./ModelModal";

// Todos los grupos arrancan expandidos: el usuario quiere ver los 101 modelos
// sin tener que adivinar que hay un acordeón escondiendo la mitad.
const COLLAPSED_BY_DEFAULT: Partial<Record<Tier, boolean>> = {};

function commonText(models: RatedModel[], pick: (m: RatedModel) => string): string | null {
  if (models.length === 0) return null;
  const first = pick(models[0]);
  return models.every((m) => pick(m) === first) ? first : null;
}

export default function ModelList({ models }: { models: RatedModel[] }) {
  const [collapsed, setCollapsed] = useState<Partial<Record<Tier, boolean>>>(COLLAPSED_BY_DEFAULT);
  const [selected, setSelected] = useState<RatedModel | null>(null);

  const byTier = new Map<Tier, RatedModel[]>();
  for (const tier of TIER_ORDER) byTier.set(tier, []);
  for (const m of models) byTier.get(m.status)!.push(m);

  const nonEmpty = TIER_ORDER.filter((t) => (byTier.get(t)?.length ?? 0) > 0);

  if (nonEmpty.length === 0) {
    return <p className="empty-state">No hay modelos que coincidan con este filtro.</p>;
  }

  return (
    <div className="model-list">
      {nonEmpty.map((tier) => {
        const items = byTier.get(tier)!;
        const groupDetail = commonText(items, (m) => m.details);
        const groupTip = commonText(items, (m) => m.os_tip);
        const isCollapsed = collapsed[tier] ?? false;

        return (
          <section className={`tier-group tier-group--${tier.toLowerCase()}`} key={tier}>
            <button
              className="tier-head"
              onClick={() => setCollapsed((c) => ({ ...c, [tier]: !isCollapsed }))}
              aria-expanded={!isCollapsed}
            >
              <span className={`tier-dot tier-dot--${tier.toLowerCase()}`} />
              <h3>{TIER_LABELS[tier]}</h3>
              <span className="tier-rule" />
              <span className="tier-count">{items.length}</span>
              <span className="tier-chevron">{isCollapsed ? "▸" : "▾"}</span>
            </button>

            {!isCollapsed && (
              <>
                {groupDetail && <p className="tier-note">{groupDetail}</p>}
                {groupTip && <p className="tier-note tier-note--tip">{groupTip}</p>}
                <div className="tier-rows">
                  {items.map((m) => (
                    <ModelRow
                      model={m}
                      key={m.id}
                      hideDetails={groupDetail !== null}
                      hideTip={groupTip !== null}
                      onClick={() => setSelected(m)}
                    />
                  ))}
                </div>
              </>
            )}
          </section>
        );
      })}

      {selected && <ModelModal model={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
