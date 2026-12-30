import { DEFAULT_NAMES, colorOf, orderOf } from './tiers.js';

// "Foto" de una tier list: filas con su nombre y las miniaturas de los raps elegidos.
// `rows` = { s: [ids], a: [ids], ... }; los ids que ya no existan se omiten.
export default function TierPreview({ names, rows, order, rapById, caption, big = false, marks = null }) {
  return (
    <figure className={`tp${big ? ' big' : ''}`}>
      <div className="tp-grid">
        {orderOf(rows, order).map((id) => ({ id, color: colorOf(id) })).map((t) => {
          const items = (rows?.[t.id] || []).map((id) => rapById[id]).filter(Boolean);
          const label = names?.[t.id] ?? DEFAULT_NAMES[t.id];
          return (
            <div className="tp-row" key={t.id}>
              <div className="tp-label" style={{ background: t.color }}><span>{label}</span></div>
              <div className="tp-items">
                {items.map((r) => (
                  <img key={r.id} className={`tp-thumb${marks?.[r.id] ? ` mark-${marks[r.id]}` : ''}`} src={r.thumbnail} alt={r.title} title={r.title} loading="lazy" referrerPolicy="no-referrer" draggable={false} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {caption && <figcaption className="tp-cap">{caption}</figcaption>}
    </figure>
  );
}
