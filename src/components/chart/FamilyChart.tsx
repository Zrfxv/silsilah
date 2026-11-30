"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Alert, StatusBadge } from "@/components/ui/primitives";
import {
  ZOOM_STEP, boxCenter, centerOn, fitTransform, matchIds, panBy, searchNodes, wheelFactor, zoomAt,
  type Size, type ViewTransform,
} from "@/lib/chart-view";
import { NODE_H, NODE_W, type Layout } from "@/lib/graph";
import { AddRelationForm } from "./AddRelationForm";
import { PersonPopup, type AddKind, type AddSlotContext } from "./PersonPopup";

const PAD = 24;
const DRAG_THRESHOLD = 4;

export interface FamilyChartProps {
  /** Laid-out graph from layoutGraph (positions in px, nodes may carry `add`). */
  layout: Layout;
  /** The signed-in user's own person, target of "Ke saya". */
  actorPersonId?: string | null;
  /** Node to centre on first (defaults to the node flagged isFocus, then to fit-to-screen). */
  focusId?: string | null;
  /** Shows a notice that the chart is partial. */
  truncated?: boolean;
  /** CSS height of the viewport, e.g. "70vh". */
  height?: string;
  /** Shows the "Mulai dari Anda" guidance banner above the chart. */
  showStartBanner?: boolean;
  onAdd?: (anchorId: string, kind: AddKind) => void;
  /** Extension point for the add form, rendered inside the popup. */
  renderAdd?: (ctx: AddSlotContext) => ReactNode;
  /** Show the email input in the add form (admins only). */
  canSetEmail?: boolean;
}

export function FamilyChart({
  layout, actorPersonId, focusId, truncated, height = "70vh", showStartBanner, onAdd, renderAdd, canSetEmail,
}: FamilyChartProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ w: 0, h: 0 });
  const [t, setT] = useState<ViewTransform>({ x: 0, y: 0, k: 1 });
  const initialised = useRef(false);
  const tRef = useRef(t);
  tRef.current = t;

  const [query, setQuery] = useState("");
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [listOpen, setListOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [startAtAdd, setStartAtAdd] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const content: Size = useMemo(() => ({ w: layout.width + PAD * 2, h: layout.height + PAD * 2 }), [layout.width, layout.height]);
  const nodeById = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout.nodes]);

  const results = useMemo(() => searchNodes(layout.nodes, query), [layout.nodes, query]);
  const matches = useMemo(() => (query.trim() ? matchIds(layout.nodes, query) : null), [layout.nodes, query]);
  const dimmed = (id: string) => (chosenId ? id !== chosenId : matches ? !matches.has(id) : false);

  // Track viewport size.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const centerNode = useCallback((id: string, k?: number) => {
    const n = nodeById.get(id);
    if (!n) return;
    const c = boxCenter({ x: n.x + PAD, y: n.y + PAD, w: NODE_W, h: NODE_H });
    setT(centerOn(c.x, c.y, size, k ?? Math.max(tRef.current.k, 0.9)));
  }, [nodeById, size]);

  const fit = useCallback(() => setT(fitTransform(content, size, PAD)), [content, size]);

  // First view: focus node when there is one, otherwise the whole chart.
  useEffect(() => {
    if (initialised.current || size.w === 0 || size.h === 0) return;
    initialised.current = true;
    const target = focusId ?? layout.nodes.find((n) => n.isFocus)?.id ?? null;
    const whole = fitTransform(content, size, PAD);
    if (target && nodeById.has(target)) {
      const k = Math.min(1, Math.max(whole.k, 0.7));
      const n = nodeById.get(target)!;
      const c = boxCenter({ x: n.x + PAD, y: n.y + PAD, w: NODE_W, h: NODE_H });
      setT(centerOn(c.x, c.y, size, whole.k >= 1 ? whole.k : k));
      setSelectedId(target);
    } else {
      setT(whole);
    }
  }, [size, focusId, layout.nodes, content, nodeById]);

  // Wheel zoom needs a non-passive listener to stop page scrolling.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      setT((cur) => zoomAt(cur, wheelFactor(e.deltaY), e.clientX - r.left, e.clientY - r.top));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Pointer drag (one pointer) and pinch (two pointers).
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragMoved = useRef(false);
  const pinchDist = useRef(0);

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest(".chart-controls, .chart-search")) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragMoved.current = false;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinchDist.current = Math.hypot(a.x - b.x, a.y - b.y);
    }
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    if (pointers.current.size === 2) {
      pointers.current.set(e.pointerId, cur);
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist.current > 0 && dist > 0) {
        const r = e.currentTarget.getBoundingClientRect();
        const mx = (a.x + b.x) / 2 - r.left;
        const my = (a.y + b.y) / 2 - r.top;
        setT((s) => zoomAt(s, dist / pinchDist.current, mx, my));
      }
      pinchDist.current = dist;
      dragMoved.current = true;
      return;
    }
    const dx = cur.x - prev.x;
    const dy = cur.y - prev.y;
    if (!dragMoved.current && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    if (!dragMoved.current) {
      dragMoved.current = true;
      setDragging(true);
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    }
    pointers.current.set(e.pointerId, cur);
    setT((s) => panBy(s, dx, dy));
  }

  function onPointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    pointers.current.delete(e.pointerId);
    pinchDist.current = 0;
    if (pointers.current.size === 0) setDragging(false);
  }

  function zoomBy(factor: number) {
    setT((s) => zoomAt(s, factor, size.w / 2, size.h / 2));
  }

  function onViewportKey(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget) return;
    const step = 60;
    const map: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (map[e.key]) {
      e.preventDefault();
      setT((s) => panBy(s, map[e.key][0], map[e.key][1]));
    } else if (e.key === "+" || e.key === "=") zoomBy(ZOOM_STEP);
    else if (e.key === "-") zoomBy(1 / ZOOM_STEP);
    else if (e.key === "0") fit();
  }

  function choose(id: string) {
    setChosenId(id);
    setSelectedId(id);
    setListOpen(false);
    const n = nodeById.get(id);
    if (n) setQuery(n.name);
    centerNode(id, 1);
  }

  function clearSearch() {
    setQuery("");
    setChosenId(null);
    setListOpen(false);
    setActiveIdx(0);
  }

  function onSearchKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setListOpen(true);
      setActiveIdx((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const r = results[activeIdx] ?? results[0];
      if (r) choose(r.id);
    } else if (e.key === "Escape") {
      if (query || chosenId) {
        e.preventDefault();
        clearSearch();
      }
    }
  }

  function openPopup(id: string, atAdd = false) {
    setSelectedId(id);
    setStartAtAdd(atAdd);
    setOpenId(id);
  }

  const openNode = openId ? nodeById.get(openId) : undefined;
  const me = actorPersonId ? nodeById.get(actorPersonId) : undefined;
  const searching = query.trim().length > 0;
  const noResult = searching && !chosenId && results.length === 0;
  const transformStyle: CSSProperties = {
    width: content.w,
    height: content.h,
    transform: `translate(${t.x}px, ${t.y}px) scale(${t.k})`,
  };

  if (layout.nodes.length === 0) {
    return <Alert tone="info">Tidak ada data yang dapat ditampilkan di bagan ini.</Alert>;
  }

  return (
    <div className="family-chart">
      {showStartBanner && me && (
        <div className="chart-banner" role="note">
          <strong>Mulai dari Anda: tambahkan ayah dan ibu</strong>
          <span>Bagan dibangun dari bawah ke atas, jadi tambahkan orang tua Anda dulu sebelum kakek, nenek, paman, atau bibi.</span>
          <button type="button" className="button button-sm" onClick={() => { centerNode(me.id, 1); openPopup(me.id, true); }}>
            Tambah ayah dan ibu
          </button>
        </div>
      )}
      {truncated && <Alert tone="warning">Bagan terlalu besar, hanya sebagian data yang ditampilkan.</Alert>}

      <div className="chart-search no-print">
        <label className="field-label" htmlFor="chart-search-input">Cari di bagan</label>
        <div className="chart-search-box">
          <input
            id="chart-search-input"
            className="input"
            type="search"
            autoComplete="off"
            placeholder="Nama atau nasab"
            role="combobox"
            aria-expanded={listOpen && results.length > 0}
            aria-controls="chart-search-list"
            aria-autocomplete="list"
            aria-activedescendant={listOpen && results[activeIdx] ? `chart-search-opt-${results[activeIdx].id}` : undefined}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setChosenId(null); setActiveIdx(0); setListOpen(true); }}
            onFocus={() => setListOpen(true)}
            onKeyDown={onSearchKey}
          />
          {(query || chosenId) && (
            <button type="button" className="button button-ghost button-sm" onClick={clearSearch} aria-label="Hapus pencarian">Hapus</button>
          )}
          {listOpen && results.length > 0 && !chosenId && (
            <ul id="chart-search-list" className="chart-search-list" role="listbox" aria-label="Hasil pencarian">
              {results.map((r, i) => (
                <li
                  key={r.id}
                  id={`chart-search-opt-${r.id}`}
                  role="option"
                  aria-selected={i === activeIdx}
                  className={`chart-search-opt${i === activeIdx ? " is-active" : ""}`}
                  onMouseDown={(e) => { e.preventDefault(); choose(r.id); }}
                  onMouseEnter={() => setActiveIdx(i)}
                >
                  <span className="chart-search-name">{r.name}</span>
                  {r.nasab && <span className="chart-search-nasab">{r.nasab}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="chart-search-msg" role="status" aria-live="polite">{noResult ? "Tidak ditemukan di bagan ini" : ""}</p>
      </div>

      <div className="chart-frame" style={{ height }}>
        <div
          ref={viewportRef}
          className={`chart-viewport${dragging ? " is-dragging" : ""}`}
          tabIndex={0}
          role="region"
          aria-label="Bagan keluarga. Geser untuk menggeser, roda mouse atau tombol plus dan minus untuk zoom"
          onKeyDown={onViewportKey}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
        >
          <div className="chart-world" style={transformStyle}>
            <svg className="chart-svg" width={content.w} height={content.h} aria-hidden="true">
              <g transform={`translate(${PAD}, ${PAD})`}>
                {layout.childLinks.map((l) => (
                  <path
                    key={l.id}
                    d={l.path}
                    className={`chart-child-link${l.fallback ? " is-fallback" : ""}`}
                    opacity={dimmed(l.childId) && dimmed(l.parentId) ? 0.25 : 1}
                  />
                ))}
                {layout.marriageLinks.map((m) => (
                  <g key={m.id} opacity={dimmed(m.husbandId) && dimmed(m.wifeId) ? 0.25 : 1}>
                    <line x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} className={`chart-marriage-link${m.implicit ? " is-implicit" : ""}`} />
                    <circle cx={(m.x1 + m.x2) / 2} cy={(m.y1 + m.y2) / 2} r={5} className="chart-marriage-ring" />
                  </g>
                ))}
              </g>
            </svg>
            {layout.nodes.map((n) => {
              const selected = n.id === selectedId;
              return (
                <div key={n.id} className="chart-node-wrap" style={{ left: n.x + PAD, top: n.y + PAD, width: NODE_W, height: NODE_H }}>
                  <button
                    type="button"
                    className={`chart-node ${n.gender === "L" ? "chart-node-male" : "chart-node-female"}${n.isFocus ? " chart-node-focus" : ""}${selected ? " chart-node-selected" : ""}${dimmed(n.id) ? " chart-node-dim" : ""}${chosenId === n.id ? " chart-node-found" : ""}`}
                    aria-haspopup="dialog"
                    aria-label={`${n.name}${n.nasab ? `, ${n.nasab}` : ""}. Buka informasi`}
                    onClick={() => openPopup(n.id)}
                  >
                    <Avatar id={n.id} name={n.name} photo={n.photo} size="md" />
                    <span className="chart-node-text">
                      <span className="chart-node-name">{n.name}</span>
                      <span className="chart-node-nasab">{n.nasab || "\u00a0"}</span>
                      <StatusBadge status={n.status} />
                    </span>
                  </button>
                  {selected && n.add && (
                    <button
                      type="button"
                      className="chart-node-plus no-print"
                      aria-label={`Tambah relasi untuk ${n.name}`}
                      onClick={() => openPopup(n.id, true)}
                    >
                      +
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="chart-controls no-print">
            <button type="button" className="button button-secondary button-sm" onClick={() => zoomBy(ZOOM_STEP)} aria-label="Perbesar">+</button>
            <button type="button" className="button button-secondary button-sm" onClick={() => zoomBy(1 / ZOOM_STEP)} aria-label="Perkecil">−</button>
            <button type="button" className="button button-secondary button-sm" onClick={fit}>Pas layar</button>
            <button type="button" className="button button-secondary button-sm" disabled={!me} onClick={() => me && (setSelectedId(me.id), centerNode(me.id, 1))}>
              Ke saya
            </button>
          </div>
        </div>
      </div>

      <div className="chart-legend" aria-label="Keterangan">
        <span className="legend-item"><span className="legend-swatch" style={{ borderLeftColor: "var(--male)", background: "var(--male-bg)" }} /> Laki-laki</span>
        <span className="legend-item"><span className="legend-swatch" style={{ borderLeftColor: "var(--female)", background: "var(--female-bg)" }} /> Perempuan</span>
        <span className="legend-item"><span className="legend-line legend-line-spouse" /> Pernikahan (suami dan istri)</span>
        <span className="legend-item"><span className="legend-line" /> Anak di bawah ibu</span>
      </div>

      {openNode && (
        <PersonPopup
          node={openNode}
          startAtAdd={startAtAdd}
          onClose={() => setOpenId(null)}
          onAdd={onAdd ? (kind) => onAdd(openNode.id, kind) : undefined}
          renderAdd={renderAdd ?? ((ctx) => <AddRelationForm {...ctx} canSetEmail={canSetEmail} />)}
        />
      )}
    </div>
  );
}
