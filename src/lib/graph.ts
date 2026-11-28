// Pure family graph builder and layout. No Prisma access here.
import { computeNasab } from "./nasab";

export type PersonStatus = "draft" | "pending" | "verified" | "rejected";

export interface GraphPerson {
  id: string;
  fullName: string;
  gender: "L" | "P";
  fatherId: string | null;
  motherId: string | null;
  status: PersonStatus;
  photo?: string | null;
}

export interface GraphMarriage {
  id: string;
  husbandId: string;
  wifeId: string;
}

export interface GraphNode {
  id: string;
  name: string;
  nasab: string;
  gender: "L" | "P";
  status: PersonStatus;
  /** Photo file name or null. Use photoUrl(id, photo) from photo.ts. */
  photo: string | null;
  /** Generation relative to the focus person: negative is up, positive is down. */
  level: number;
  isFocus: boolean;
}

export interface GraphEdge {
  id: string;
  type: "parent" | "spouse";
  /** For parent edges: the parent. For spouse edges: the husband. */
  source: string;
  /** For parent edges: the child. For spouse edges: the wife. */
  target: string;
}

export interface FamilyGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export const MAX_GENERATIONS = 5;

export function clampDepth(n: number, fallback = 2): number {
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MAX_GENERATIONS, Math.max(0, Math.trunc(n)));
}

/**
 * Builds nodes and edges around `focusId`: ancestors up to `up` generations
 * (father and mother lines), descendants down to `down` generations, plus the
 * spouses of the focus person and of every descendant.
 */
export function buildGraph(
  people: GraphPerson[],
  marriages: GraphMarriage[],
  focusId: string,
  opts: { up: number; down: number; verifiedOnly: boolean },
): FamilyGraph {
  const byId = new Map(people.map((p) => [p.id, p]));
  const focus = byId.get(focusId);
  if (!focus) return { nodes: [], edges: [] };
  const up = clampDepth(opts.up);
  const down = clampDepth(opts.down);
  const allowed = (p: GraphPerson | undefined): p is GraphPerson =>
    !!p && (!opts.verifiedOnly || p.status === "verified" || p.id === focusId);

  const levels = new Map<string, number>([[focusId, 0]]);
  const order: string[] = [focusId];
  const add = (id: string, level: number) => {
    if (levels.has(id)) return false;
    levels.set(id, level);
    order.push(id);
    return true;
  };

  // Ancestors, breadth first.
  let frontier = [focus];
  for (let d = 1; d <= up; d++) {
    const next: GraphPerson[] = [];
    for (const child of frontier) {
      for (const pid of [child.fatherId, child.motherId]) {
        const parent = pid ? byId.get(pid) : undefined;
        if (allowed(parent) && add(parent.id, -d)) next.push(parent);
      }
    }
    frontier = next;
  }

  // Descendants, breadth first.
  const childrenOf = new Map<string, GraphPerson[]>();
  for (const p of people) {
    for (const pid of [p.fatherId, p.motherId]) {
      if (pid) childrenOf.set(pid, [...(childrenOf.get(pid) ?? []), p]);
    }
  }
  const lineLevels = [focus];
  frontier = [focus];
  for (let d = 1; d <= down; d++) {
    const next: GraphPerson[] = [];
    for (const parent of frontier) {
      for (const child of childrenOf.get(parent.id) ?? []) {
        if (allowed(child) && add(child.id, d)) next.push(child);
      }
    }
    lineLevels.push(...next);
    frontier = next;
  }

  // Spouses of the focus person and of every descendant, at the same level.
  const edges: GraphEdge[] = [];
  const spouseHolders = lineLevels.map((p) => p.id);
  for (const m of marriages) {
    const holder = spouseHolders.find((id) => id === m.husbandId || id === m.wifeId);
    if (!holder) continue;
    const other = holder === m.husbandId ? m.wifeId : m.husbandId;
    const spouse = byId.get(other);
    if (!allowed(spouse)) continue;
    add(spouse.id, levels.get(holder) as number);
  }
  for (const m of marriages) {
    if (levels.has(m.husbandId) && levels.has(m.wifeId) && spouseHolders.some((id) => id === m.husbandId || id === m.wifeId)) {
      edges.push({ id: `spouse:${m.id}`, type: "spouse", source: m.husbandId, target: m.wifeId });
    }
  }
  for (const id of order) {
    const p = byId.get(id) as GraphPerson;
    for (const pid of [p.fatherId, p.motherId]) {
      if (pid && levels.has(pid)) edges.push({ id: `parent:${pid}:${id}`, type: "parent", source: pid, target: id });
    }
  }

  const nodes = order.map((id): GraphNode => {
    const p = byId.get(id) as GraphPerson;
    return {
      id,
      name: p.fullName || "(menunggu verifikasi)",
      nasab: computeNasab(p, p.fatherId ? byId.get(p.fatherId) : null),
      gender: p.gender,
      status: p.status,
      photo: p.photo ?? null,
      level: levels.get(id) as number,
      isFocus: id === focusId,
    };
  });
  return { nodes, edges };
}

export const NODE_W = 170;
export const NODE_H = 72;
const GAP_X = 30;
const GAP_Y = 70;

export interface PositionedNode extends GraphNode {
  x: number;
  y: number;
}

/** Simple layered layout: one row per generation, rows centered on each other. */
export function layoutGraph(graph: FamilyGraph): { nodes: PositionedNode[]; width: number; height: number } {
  const rows = new Map<number, GraphNode[]>();
  for (const n of graph.nodes) rows.set(n.level, [...(rows.get(n.level) ?? []), n]);
  const spouseOf = new Map<string, string[]>();
  for (const e of graph.edges) {
    if (e.type !== "spouse") continue;
    spouseOf.set(e.source, [...(spouseOf.get(e.source) ?? []), e.target]);
    spouseOf.set(e.target, [...(spouseOf.get(e.target) ?? []), e.source]);
  }
  const levelKeys = [...rows.keys()].sort((a, b) => a - b);
  const minLevel = levelKeys[0] ?? 0;
  const ordered = new Map<number, GraphNode[]>();
  for (const k of levelKeys) {
    // Keep each spouse next to their partner.
    const list = rows.get(k) as GraphNode[];
    const seen = new Set<string>();
    const out: GraphNode[] = [];
    for (const n of list) {
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      out.push(n);
      for (const sid of spouseOf.get(n.id) ?? []) {
        const s = list.find((x) => x.id === sid);
        if (s && !seen.has(s.id)) {
          seen.add(s.id);
          out.push(s);
        }
      }
    }
    ordered.set(k, out);
  }
  const rowWidth = (n: number) => n * NODE_W + Math.max(0, n - 1) * GAP_X;
  const width = Math.max(NODE_W, ...levelKeys.map((k) => rowWidth((ordered.get(k) as GraphNode[]).length)));
  const nodes: PositionedNode[] = [];
  for (const k of levelKeys) {
    const list = ordered.get(k) as GraphNode[];
    const offset = (width - rowWidth(list.length)) / 2;
    list.forEach((n, i) => {
      nodes.push({ ...n, x: offset + i * (NODE_W + GAP_X), y: (k - minLevel) * (NODE_H + GAP_Y) });
    });
  }
  const height = levelKeys.length * NODE_H + Math.max(0, levelKeys.length - 1) * GAP_Y;
  return { nodes, width, height };
}
