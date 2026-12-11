import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  DndContext, DragOverlay, MouseSensor, TouchSensor, useSensor, useSensors,
  pointerWithin, closestCenter, useDroppable,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

// Filas por defecto. Los nombres (S, A, B...) los puede cambiar la persona.
const DEFAULT_TIERS = [
  { id: 's', name: 'S', color: 'var(--tier-s)' },
  { id: 'a', name: 'A', color: 'var(--tier-a)' },
  { id: 'b', name: 'B', color: 'var(--tier-b)' },
  { id: 'c', name: 'C', color: 'var(--tier-c)' },
  { id: 'd', name: 'D', color: 'var(--tier-d)' },
  { id: 'f', name: 'F', color: 'var(--tier-f)' },
];
const DEFAULT_NAMES = Object.fromEntries(DEFAULT_TIERS.map((t) => [t.id, t.name]));

function buildInitialState(raps, storageKey) {
  const valid = new Set(raps.map((r) => r.id));
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch { /* sin borrador */ }

  const containers = { bank: [] };
  DEFAULT_TIERS.forEach((t) => { containers[t.id] = []; });
  const seen = new Set();
  const take = (key) => {
    const out = [];
    for (const id of saved?.containers?.[key] || []) {
      if (valid.has(id) && !seen.has(id)) { seen.add(id); out.push(id); }
    }
    return out;
  };
  DEFAULT_TIERS.forEach((t) => { containers[t.id] = take(t.id); });
  const savedBank = take('bank');
  // Raps que no estaban en el borrador (nuevos): van al inicio del banco.
  const fresh = raps.filter((r) => !seen.has(r.id)).map((r) => r.id);
  containers.bank = [...fresh, ...savedBank];

  return { containers, names: { ...DEFAULT_NAMES, ...(saved?.names || {}) } };
}

// Nombre de la fila: admite varias líneas (Enter) y salto automático. La fila crece
// según el texto, y la letra se achica un poco cuando el texto es largo.
function NameBox({ value, onChange, label }) {
  const ref = useRef(null);
  const fit = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };
  useLayoutEffect(fit, [value]);
  useEffect(() => {
    window.addEventListener('resize', fit);
    document.fonts?.ready.then(fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  const size = value.length > 40 ? 'xs' : value.length > 18 ? 'sm' : value.length > 8 ? 'md' : 'lg';
  return (
    <textarea
      ref={ref}
      rows={1}
      className={`name-${size}`}
      value={value}
      maxLength={80}
      aria-label={label}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function Tile({ rap, caption, selected, dragging, onClick, innerRef, style, ...rest }) {
  return (
    <div
      ref={innerRef}
      style={style}
      className={`tile${selected ? ' selected' : ''}${dragging ? ' ghost' : ''}`}
      title={rap.title}
      onClick={onClick}
      {...rest}
    >
      <img src={rap.thumbnail} alt={rap.title} loading="lazy" draggable={false} />
      {caption && <span className="cap">{caption}</span>}
    </div>
  );
}

function SortableTile({ rap, caption, selected, onSelect }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: rap.id });
  return (
    <Tile
      rap={rap}
      caption={caption}
      selected={selected}
      dragging={isDragging}
      innerRef={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      onClick={(e) => { e.stopPropagation(); onSelect(rap.id); }}
      {...attributes}
      {...listeners}
    />
  );
}

function DropZone({ id, ids, className, onClickZone, children }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={`${className}${isOver ? ' over' : ''}`} onClick={onClickZone}>
      <SortableContext items={ids} strategy={rectSortingStrategy}>{children}</SortableContext>
    </div>
  );
}

const collision = (args) => {
  const within = pointerWithin(args);
  return within.length ? within : closestCenter(args);
};

export default function TierMaker({ title, raps, storageKey, artistNames }) {
  const [state, setState] = useState(() => buildInitialState(raps, storageKey));
  const [activeId, setActiveId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const { containers, names } = state;

  const rapById = Object.fromEntries(raps.map((r) => [r.id, r]));
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
  );

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch { /* sin almacenamiento */ }
  }, [state, storageKey]);

  const setContainers = (fn) => setState((s) => ({ ...s, containers: fn(s.containers) }));
  const findContainer = (id, c = containers) =>
    id in c ? id : Object.keys(c).find((k) => c[k].includes(id));

  const caption = (rap) => {
    const who = artistNames?.[rap.channelKey];
    return who ? `${who} · ${rap.title}` : rap.title;
  };

  function onDragStart(e) { setActiveId(e.active.id); setSelectedId(null); }

  function onDragOver({ active, over }) {
    if (!over) return;
    setContainers((c) => {
      const from = findContainer(active.id, c);
      const to = findContainer(over.id, c);
      if (!from || !to || from === to) return c;
      const overIndex = c[to].indexOf(over.id);
      const insertAt = overIndex >= 0 ? overIndex : c[to].length;
      return {
        ...c,
        [from]: c[from].filter((id) => id !== active.id),
        [to]: [...c[to].slice(0, insertAt), active.id, ...c[to].slice(insertAt)],
      };
    });
  }

  function onDragEnd({ active, over }) {
    setActiveId(null);
    if (!over) return;
    setContainers((c) => {
      const from = findContainer(active.id, c);
      const to = findContainer(over.id, c);
      if (!from || from !== to) return c;
      const oldIndex = c[from].indexOf(active.id);
      const newIndex = c[to].indexOf(over.id);
      if (newIndex < 0 || oldIndex === newIndex) return c;
      return { ...c, [from]: arrayMove(c[from], oldIndex, newIndex) };
    });
  }

  // Alternativa sin arrastrar (útil en celular): tocar un rap y luego una fila.
  function placeSelectedIn(containerId) {
    if (!selectedId) return;
    setContainers((c) => {
      const next = {};
      for (const k of Object.keys(c)) next[k] = c[k].filter((id) => id !== selectedId);
      next[containerId] = [...next[containerId], selectedId];
      return next;
    });
    setSelectedId(null);
  }

  function reset() {
    if (!window.confirm('¿Reiniciar esta tier list? Se pierde lo que llevas.')) return;
    setState({
      containers: { bank: raps.map((r) => r.id), ...Object.fromEntries(DEFAULT_TIERS.map((t) => [t.id, []])) },
      names: { ...DEFAULT_NAMES },
    });
    setSelectedId(null);
  }

  const placedCount = raps.length - containers.bank.length;

  return (
    <div className="tm">
      <div className="tm-head">
        <a className="back" href="#/">← Volver</a>
        <h1>{title}</h1>
        <p className="muted">
          {placedCount} / {raps.length} raps clasificados · arrastra, o toca un rap y luego una fila
        </p>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        <div className="tiers">
          {DEFAULT_TIERS.map((t) => (
            <div className="tier-row" key={t.id}>
              <div className="tier-label" style={{ background: t.color }}>
                <NameBox
                  value={names[t.id]}
                  label={`Nombre de la fila ${t.id.toUpperCase()}`}
                  onChange={(v) => setState((s) => ({ ...s, names: { ...s.names, [t.id]: v } }))}
                />
              </div>
              <DropZone id={t.id} ids={containers[t.id]} className="tier-drop" onClickZone={() => placeSelectedIn(t.id)}>
                {containers[t.id].map((id) => (
                  <SortableTile key={id} rap={rapById[id]} selected={selectedId === id} onSelect={(x) => setSelectedId((p) => (p === x ? null : x))} />
                ))}
              </DropZone>
            </div>
          ))}
        </div>

        <div className="bank-head">
          <h2 className="section-title">Raps sin clasificar ({containers.bank.length})</h2>
          <button className="btn-ghost" onClick={reset}>Reiniciar</button>
        </div>
        <DropZone id="bank" ids={containers.bank} className="bank" onClickZone={() => placeSelectedIn('bank')}>
          {containers.bank.map((id) => (
            <SortableTile key={id} rap={rapById[id]} caption={caption(rapById[id])} selected={selectedId === id} onSelect={(x) => setSelectedId((p) => (p === x ? null : x))} />
          ))}
        </DropZone>

        <DragOverlay>
          {activeId ? <Tile rap={rapById[activeId]} /> : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
