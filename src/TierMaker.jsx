import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  DndContext, DragOverlay, MouseSensor, TouchSensor, useSensor, useSensors,
  pointerWithin, closestCenter, useDroppable,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import SaveBar from './SaveBar.jsx';
import Community from './Community.jsx';
import { openAuthModal, useIdentity } from './identity.js';
import { apiConfigured, getTierlist, saveTierlist } from './api.js';

import { DEFAULT_NAMES, DEFAULT_ORDER, MAX_ROWS, ROW_IDS, colorOf, orderOf } from './tiers.js';

function layout(raps, saved) {
  const valid = new Set(raps.map((r) => r.id));
  const order = saved ? orderOf(saved.rows, saved.order) : DEFAULT_ORDER;
  const containers = { bank: [] };
  const seen = new Set();
  const take = (key) => {
    const out = [];
    for (const id of saved?.rows?.[key] || []) {
      if (valid.has(id) && !seen.has(id)) { seen.add(id); out.push(id); }
    }
    return out;
  };
  ROW_IDS.forEach((id) => { containers[id] = order.includes(id) ? take(id) : []; });
  const savedBank = take('bank');
  // Lo que no esté en ninguna fila activa (raps nuevos, o de filas ya quitadas) vuelve al banco.
  const fresh = raps.filter((r) => !seen.has(r.id)).map((r) => r.id);
  containers.bank = [...fresh, ...savedBank];

  const names = { ...DEFAULT_NAMES };
  for (const id of ROW_IDS) {
    const n = saved?.names?.[id];
    if (typeof n === 'string') names[id] = n.slice(0, 80);
  }
  return {
    containers,
    names,
    order,
    description: typeof saved?.description === 'string' ? saved.description.slice(0, 500) : '',
  };
}

function buildInitialState(raps, storageKey) {
  let draft = null;
  try { draft = JSON.parse(localStorage.getItem(storageKey)); } catch { /* sin borrador */ }
  // Borradores viejos guardaban "rowCount" (las primeras N filas) en vez del orden.
  const order = draft?.order ?? (draft?.rowCount ? ROW_IDS.slice(0, draft.rowCount) : undefined);
  const asSaved = draft
    ? { rows: draft.containers, names: draft.names, description: draft.description, order }
    : null;
  return { state: layout(raps, asSaved), hadDraft: Boolean(draft) };
}

const stateFromPublished = (raps, pub) =>
  layout(raps, { rows: pub.data?.rows, names: pub.data?.names, description: pub.description, order: pub.data?.order });

// Lo que se publica: solo las filas activas, con su nombre y su orden (el banco no).
const toPayload = (state) => ({
  names: Object.fromEntries(state.order.map((id) => [id, state.names[id]])),
  rows: Object.fromEntries(state.order.map((id) => [id, state.containers[id]])),
  order: state.order,
});

function sameAsPublished(state, pub) {
  if (!pub) return false;
  if ((state.description || '').trim() !== (pub.description || '').trim()) return false;
  if (state.order.join() !== orderOf(pub.data?.rows, pub.data?.order).join()) return false;
  return state.order.every((id) =>
    state.names[id] === (pub.data?.names?.[id] ?? DEFAULT_NAMES[id]) &&
    state.containers[id].join(',') === (pub.data?.rows?.[id] || []).join(','));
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

const isRowId = (id) => String(id).startsWith('row:');

// Al arrastrar una FILA solo cuentan las demás filas; al arrastrar un RAP solo cuentan las zonas de raps.
const collision = (args) => {
  const rowDrag = isRowId(args.active.id);
  const a = { ...args, droppableContainers: args.droppableContainers.filter((c) => isRowId(c.id) === rowDrag) };
  const within = pointerWithin(a); // la fila/rap cae donde está el cursor
  return within.length ? within : closestCenter(a);
};

// Una fila de la tier list. El cuadro de color es el agarradero: mantenlo presionado y arrastra para moverla.
function SortableRow({ id, color, index, total, onMove, onRemove, nameBox, children }) {
  const { setNodeRef, setActivatorNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: `row:${id}` });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 6 : undefined,
  };
  return (
    <div ref={setNodeRef} style={style} className={`tier-row${isDragging ? ' dragging' : ''}`}>
      <div
        ref={setActivatorNodeRef}
        className="tier-label"
        style={{ background: color }}
        title="Mantén presionado y arrastra para subir o bajar esta fila"
        {...listeners}
      >
        <span className="grip" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><circle cx="9" cy="6" r="1.8" /><circle cx="15" cy="6" r="1.8" /><circle cx="9" cy="12" r="1.8" /><circle cx="15" cy="12" r="1.8" /><circle cx="9" cy="18" r="1.8" /><circle cx="15" cy="18" r="1.8" /></svg>
        </span>
        {nameBox}
      </div>
      <div className="tier-ctl">
        <button className="ctl" onClick={() => onMove(-1)} disabled={index === 0} title="Subir fila" aria-label="Subir fila">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6" /></svg>
        </button>
        <button className="ctl" onClick={() => onMove(1)} disabled={index === total - 1} title="Bajar fila" aria-label="Bajar fila">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </button>
        <button className="ctl del" onClick={onRemove} disabled={total <= 1} title="Quitar esta fila" aria-label="Quitar esta fila">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14" /></svg>
        </button>
      </div>
      {children}
    </div>
  );
}

export default function TierMaker({ title, raps, storageKey, category, artistNames }) {
  const initial = useRef(null);
  if (!initial.current) initial.current = buildInitialState(raps, storageKey);
  const [state, setState] = useState(initial.current.state);
  const identity = useIdentity();
  const [published, setPublished] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [activeRow, setActiveRow] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const { containers, names } = state;
  const tiers = state.order.map((id) => ({ id, color: colorOf(id) }));

  const rapById = Object.fromEntries(raps.map((r) => [r.id, r]));
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
  );

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch { /* sin almacenamiento */ }
  }, [state, storageKey]);

  // Si ya publicaste en esta categoría, la traemos (y la cargamos si no hay borrador local).
  useEffect(() => {
    if (!apiConfigured || !identity) { setPublished(null); return undefined; }
    let alive = true;
    getTierlist(identity.name, category)
      .then((pub) => {
        if (!alive) return;
        setPublished(pub);
        if (pub && !initial.current.hadDraft) setState(stateFromPublished(raps, pub));
      })
      .catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity?.name, category]);

  // Si llegan raps nuevos mientras la página está abierta (búsqueda al entrar), van al inicio del banco.
  useEffect(() => {
    setState((s) => {
      const have = new Set(Object.values(s.containers).flat());
      const missing = raps.filter((r) => !have.has(r.id)).map((r) => r.id);
      return missing.length ? { ...s, containers: { ...s.containers, bank: [...missing, ...s.containers.bank] } } : s;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raps.length]);

  // Al terminar de clasificar todo, si aún no tienes nombre, se abre la ventana para crearlo.
  const bankLen = state.containers.bank.length;
  const prevBank = useRef(bankLen);
  useEffect(() => {
    if (prevBank.current > 0 && bankLen === 0 && apiConfigured && !identity) openAuthModal();
    prevBank.current = bankLen;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bankLen]);

  async function publish() {
    const payload = toPayload(state);
    const description = state.description.trim();
    const res = await saveTierlist(identity, category, description, payload);
    setPublished({ description, data: payload, updated_at: res.updated_at });
    return res;
  }

  const setContainers = (fn) => setState((s) => ({ ...s, containers: fn(s.containers) }));
  const findContainer = (id, c = containers) =>
    id in c ? id : Object.keys(c).find((k) => c[k].includes(id));

  const caption = (rap) => {
    const who = artistNames?.[rap.channelKey];
    return who ? `${who} · ${rap.title}` : rap.title;
  };

  function onDragStart(e) {
    setSelectedId(null);
    if (isRowId(e.active.id)) setActiveRow(String(e.active.id).slice(4));
    else setActiveId(e.active.id);
  }

  function onDragOver({ active, over }) {
    if (!over || isRowId(active.id)) return;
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
    setActiveRow(null);
    if (isRowId(active.id)) { // se soltó una fila: queda en el lugar de la fila sobre la que se soltó
      if (!over || !isRowId(over.id) || over.id === active.id) return;
      const from = String(active.id).slice(4);
      const to = String(over.id).slice(4);
      setState((st) => {
        const i = st.order.indexOf(from);
        const j = st.order.indexOf(to);
        return i < 0 || j < 0 ? st : { ...st, order: arrayMove(st.order, i, j) };
      });
      return;
    }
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

  // Tocar un rap: lo selecciona. Si ya había otro seleccionado, ese otro se coloca
  // en la posición del rap tocado (así se puede ordenar sin arrastrar, también en filas llenas).
  function tapTile(id) {
    if (!selectedId || selectedId === id) { setSelectedId((p) => (p === id ? null : id)); return; }
    setContainers((c) => {
      const to = findContainer(id, c);
      const next = {};
      for (const k of Object.keys(c)) next[k] = c[k].filter((x) => x !== selectedId);
      const at = next[to].indexOf(id);
      next[to] = [...next[to].slice(0, at), selectedId, ...next[to].slice(at)];
      return next;
    });
    setSelectedId(null);
  }

  function reset() {
    if (!window.confirm('¿Reiniciar esta tier list? Se pierde lo que llevas.')) return;
    setState(layout(raps, null));
    setSelectedId(null);
  }

  function addRow() {
    setState((s) => {
      const id = ROW_IDS.find((x) => !s.order.includes(x));
      if (!id) return s;
      return { ...s, order: [...s.order, id], names: { ...s.names, [id]: DEFAULT_NAMES[id] } };
    });
  }

  // Quita la fila que elijas; sus raps vuelven al banco.
  function removeRow(id) {
    if (state.order.length <= 1) return;
    const inRow = state.containers[id].length;
    if (inRow && !window.confirm(`La fila «${state.names[id]}» tiene ${inRow} rap(s). Volverán a «Raps sin clasificar». ¿Quitarla?`)) return;
    setSelectedId(null);
    setState((s) => ({
      ...s,
      order: s.order.filter((x) => x !== id),
      containers: { ...s.containers, [id]: [], bank: [...s.containers[id], ...s.containers.bank] },
    }));
  }

  // Sube (-1) o baja (+1) una fila.
  function moveRow(id, delta) {
    setState((s) => {
      const i = s.order.indexOf(id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= s.order.length) return s;
      const order = [...s.order];
      [order[i], order[j]] = [order[j], order[i]];
      return { ...s, order };
    });
  }


  const placedCount = raps.length - containers.bank.length;
  // Raps que salieron después de la última vez que guardaste.
  const newSince = published
    ? raps.filter((r) => new Date(r.publishedAt) > new Date(published.updated_at)).length
    : 0;

  return (
    <div className="tm">
      <div className="tm-head">
        <a className="back" href="#/">← Volver</a>
        <h1>{title}</h1>
        <p className="credit">hecho por <b>mesu_dlv</b></p>
        <p className="muted">
          {placedCount} / {raps.length} raps clasificados · arrastra, o toca un rap y luego una fila
        </p>
        {newSince > 0 && (
          <p className="notice">
            Salieron {newSince} {newSince === 1 ? 'rap nuevo' : 'raps nuevos'} desde la última vez que guardaste tu tier list.
            Los encuentras al inicio de «Raps sin clasificar». Cuando los ubiques, pulsa «Actualizar tier list»: se guarda una versión nueva y se conserva la anterior.
          </p>
        )}
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => { setActiveId(null); setActiveRow(null); }}
      >
        <div className="tiers">
          <SortableContext items={state.order.map((id) => `row:${id}`)} strategy={verticalListSortingStrategy}>
            {tiers.map((t, idx) => (
              <SortableRow
                key={t.id}
                id={t.id}
                color={t.color}
                index={idx}
                total={tiers.length}
                onMove={(d) => moveRow(t.id, d)}
                onRemove={() => removeRow(t.id)}
                nameBox={(
                  <NameBox
                    value={names[t.id]}
                    label={`Nombre de la fila ${names[t.id]}`}
                    onChange={(v) => setState((st) => ({ ...st, names: { ...st.names, [t.id]: v } }))}
                  />
                )}
              >
                <DropZone id={t.id} ids={containers[t.id]} className="tier-drop" onClickZone={() => placeSelectedIn(t.id)}>
                  {containers[t.id].map((id) => (
                    <SortableTile key={id} rap={rapById[id]} selected={selectedId === id} onSelect={tapTile} />
                  ))}
                </DropZone>
              </SortableRow>
            ))}
          </SortableContext>
        </div>

        <div className="tier-tools">
          <button className="btn-ghost" onClick={addRow} disabled={state.order.length >= MAX_ROWS}>+ Agregar fila</button>
          <span className="muted">{state.order.length} {state.order.length === 1 ? 'fila' : 'filas'} · mantén presionado el cuadro de color y arrástralo para subir o bajar la fila · el botón − la quita</span>
        </div>

        <div className="bank-head">
          <h2 className="section-title">Raps sin clasificar ({containers.bank.length})</h2>
          <button className="btn-ghost" onClick={reset}>Reiniciar</button>
        </div>
        <DropZone id="bank" ids={containers.bank} className="bank" onClickZone={() => placeSelectedIn('bank')}>
          {containers.bank.map((id) => (
            <SortableTile key={id} rap={rapById[id]} caption={caption(rapById[id])} selected={selectedId === id} onSelect={tapTile} />
          ))}
        </DropZone>

        <DragOverlay>
          {activeId ? <Tile rap={rapById[activeId]} /> : null}
        </DragOverlay>
      </DndContext>

      <SaveBar
        title={title}
        names={state.names}
        rows={toPayload(state).rows}
        order={state.order}
        rapById={rapById}
        description={state.description}
        onDescription={(v) => setState((s) => ({ ...s, description: v }))}
        placedCount={placedCount}
        published={published}
        dirty={!sameAsPublished(state, published)}
        onPublish={publish}
        onLoadPublished={() => published && setState(stateFromPublished(raps, published))}
      />

      <Community
        category={category}
        title={title}
        rapById={rapById}
        reloadKey={published?.updated_at}
        onEdit={(it) => { setState(stateFromPublished(raps, it)); setSelectedId(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
        onDeleted={() => { setPublished(null); setState(layout(raps, null)); setSelectedId(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
      />
    </div>
  );
}
