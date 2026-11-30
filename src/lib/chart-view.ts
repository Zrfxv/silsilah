// Pure maths for the interactive family chart: pan, zoom, fit, centre and search.
// Screen position = world position * k + (x, y). No DOM access here.
import { normalizeName } from "./duplicates";

export interface ViewTransform {
  x: number;
  y: number;
  k: number;
}

export interface Size {
  w: number;
  h: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const MIN_SCALE = 0.15;
export const MAX_SCALE = 2.5;
export const ZOOM_STEP = 1.25;
export const MAX_SEARCH_RESULTS = 8;

export function clampScale(k: number, min = MIN_SCALE, max = MAX_SCALE): number {
  if (!Number.isFinite(k)) return 1;
  return Math.min(max, Math.max(min, k));
}

/** Scale that fits `content` inside `viewport` with `padding` on every side (never above `maxK`). */
export function fitScale(content: Size, viewport: Size, padding = 24, maxK = 1): number {
  if (content.w <= 0 || content.h <= 0 || viewport.w <= 0 || viewport.h <= 0) return 1;
  const kx = (viewport.w - padding * 2) / content.w;
  const ky = (viewport.h - padding * 2) / content.h;
  return clampScale(Math.min(kx, ky, maxK));
}

/** Transform that shows the whole content centred in the viewport. */
export function fitTransform(content: Size, viewport: Size, padding = 24, maxK = 1): ViewTransform {
  const k = fitScale(content, viewport, padding, maxK);
  return {
    k,
    x: (viewport.w - content.w * k) / 2,
    y: (viewport.h - content.h * k) / 2,
  };
}

/** Transform that puts the world point (cx, cy) in the middle of the viewport at scale `k`. */
export function centerOn(cx: number, cy: number, viewport: Size, k: number): ViewTransform {
  const kk = clampScale(k);
  return { k: kk, x: viewport.w / 2 - cx * kk, y: viewport.h / 2 - cy * kk };
}

/** Centre of a box in world coordinates. */
export function boxCenter(b: Box): { x: number; y: number } {
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

/** Zoom by `factor` keeping the screen point (px, py) fixed. */
export function zoomAt(t: ViewTransform, factor: number, px: number, py: number): ViewTransform {
  const k = clampScale(t.k * factor);
  const real = k / t.k;
  return { k, x: px - (px - t.x) * real, y: py - (py - t.y) * real };
}

export function panBy(t: ViewTransform, dx: number, dy: number): ViewTransform {
  return { ...t, x: t.x + dx, y: t.y + dy };
}

/** Wheel delta (pixels, positive is scroll down) to a zoom factor: scroll up zooms in. */
export function wheelFactor(deltaY: number): number {
  const f = Math.exp(-deltaY * 0.0015);
  return Math.min(1.5, Math.max(1 / 1.5, f));
}

export interface Searchable {
  id: string;
  name: string;
  nasab: string;
}

/**
 * Nodes whose normalized name or nasab contains the normalized query. Name matches come before
 * nasab-only matches. An empty query matches nothing.
 */
export function searchNodes<T extends Searchable>(nodes: T[], query: string, limit = MAX_SEARCH_RESULTS): T[] {
  const q = normalizeName(query);
  if (!q) return [];
  const byName: T[] = [];
  const byNasab: T[] = [];
  for (const n of nodes) {
    if (normalizeName(n.name).includes(q)) byName.push(n);
    else if (normalizeName(n.nasab).includes(q)) byNasab.push(n);
  }
  return [...byName, ...byNasab].slice(0, limit);
}

/** Ids of every node that matches the query (no limit), for dimming the rest. */
export function matchIds<T extends Searchable>(nodes: T[], query: string): Set<string> {
  return new Set(searchNodes(nodes, query, Number.MAX_SAFE_INTEGER).map((n) => n.id));
}
