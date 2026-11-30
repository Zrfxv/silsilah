// Pure family graph builder and layout. No Prisma access here.
import { computeNasab } from "./nasab";
import type { Additions } from "./paths";

export type PersonStatus = "draft" | "pending" | "verified" | "rejected";

export interface GraphPerson {
  id: string;
  fullName: string;
  gender: "L" | "P";
  fatherId: string | null;
  motherId: string | null;
  status: PersonStatus;
  photo?: string | null;
  /** Four digit year strings, already redacted for hidden people. */
  birthYear?: string | null;
  deathYear?: string | null;
}

export interface GraphMarriage {
  id: string;
  husbandId: string;
  wifeId: string;
  /** Used only to choose between several rows of the same couple (remarriage). */
  status?: string;
  startDate?: Date | string | null;
  createdAt?: Date | string | null;
}

export interface GraphNode {
  id: string;
  name: string;
  nasab: string;
  gender: "L" | "P";
  status: PersonStatus;
  /** Photo file name or null. Use photoUrl(id, photo) from photo.ts. */
  photo: string | null;
  birthYear: string | null;
  deathYear: string | null;
  /** Generation relative to the focus person (negative is up) or, in the whole graph, from the topmost ancestors (0). */
  level: number;
  isFocus: boolean;
  /** What may be added from this node. Filled by the page/loader with availableAdditions(). */
  add?: Additions;
}

export interface GraphEdge {
  id: string;
  type: "parent" | "spouse";
  /** For parent edges: the mother (or the father as fallback). For spouse edges: the husband. */
  source: string;
  /** For parent edges: the child. For spouse edges: the wife. */
  target: string;
  /** Parent edges only: which parent the edge starts from. */
  role?: "mother" | "father";
  /** Parent edges only: true when the child hangs from the father because the mother is not in the graph. */
  fallback?: boolean;
  /** Spouse edges only: the Marriage row, absent for implicit couples. */
  marriageId?: string;
  /** Spouse edges only: true when no Marriage row exists but both parents of a child are known. */
  implicit?: boolean;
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

function toNode(p: GraphPerson, byId: Map<string, GraphPerson>, level: number, isFocus: boolean): GraphNode {
  return {
    id: p.id,
    name: p.fullName || "(menunggu verifikasi)",
    nasab: computeNasab(p, p.fatherId ? byId.get(p.fatherId) : null),
    gender: p.gender,
    status: p.status,
    photo: p.photo ?? null,
    birthYear: p.birthYear ?? null,
    deathYear: p.deathYear ?? null,
    level,
    isFocus,
  };
}

/**
 * Edges among the included ids.
 * - A child hangs from its mother only. When the mother is not included the child hangs from
 *   the father with fallback:true. A father->child edge is never emitted next to a mother edge.
 * - Spouse edges come from Marriage rows; a father and mother of any person that have no Marriage
 *   row get an implicit spouse edge, so legacy data stays connected.
 */
function time(v: Date | string | null | undefined): number {
  return v ? new Date(v).getTime() || 0 : 0;
}

/** One marriage per couple: the same couple may have several rows, prefer "married", else the latest. */
export function dedupeMarriages(marriages: GraphMarriage[]): GraphMarriage[] {
  const best = new Map<string, GraphMarriage>();
  const rank = (m: GraphMarriage) => [m.status === "married" ? 1 : 0, time(m.startDate), time(m.createdAt)];
  for (const m of marriages) {
    const key = `${m.husbandId}:${m.wifeId}`;
    const cur = best.get(key);
    if (!cur) {
      best.set(key, m);
      continue;
    }
    const a = rank(m);
    const b = rank(cur);
    const better = a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] !== b[2] ? a[2] > b[2] : m.id > cur.id;
    if (better) best.set(key, m);
  }
  return [...best.values()];
}

function buildEdges(
  people: GraphPerson[],
  marriages: GraphMarriage[],
  included: Set<string>,
  order: string[],
  byId: Map<string, GraphPerson>,
): GraphEdge[] {
  const edges: GraphEdge[] = [];
  const married = new Set<string>();
  for (const m of dedupeMarriages(marriages)) {
    if (!included.has(m.husbandId) || !included.has(m.wifeId)) continue;
    married.add(`${m.husbandId}:${m.wifeId}`);
    edges.push({ id: `spouse:${m.id}`, type: "spouse", source: m.husbandId, target: m.wifeId, marriageId: m.id, implicit: false });
  }
  const implicit = new Set<string>();
  for (const p of people) {
    if (!p.fatherId || !p.motherId) continue;
    const key = `${p.fatherId}:${p.motherId}`;
    if (married.has(key) || implicit.has(key)) continue;
    if (!included.has(p.fatherId) || !included.has(p.motherId)) continue;
    // Only couples that have a marriage for the same pair in either direction are skipped.
    implicit.add(key);
    edges.push({ id: `spouse:implicit:${p.fatherId}:${p.motherId}`, type: "spouse", source: p.fatherId, target: p.motherId, implicit: true });
  }
  for (const id of order) {
    const p = byId.get(id) as GraphPerson;
    if (p.motherId && included.has(p.motherId)) {
      edges.push({ id: `parent:${p.motherId}:${id}`, type: "parent", source: p.motherId, target: id, role: "mother" });
    } else if (p.fatherId && included.has(p.fatherId)) {
      edges.push({ id: `parent:${p.fatherId}:${id}`, type: "parent", source: p.fatherId, target: id, role: "father", fallback: true });
    }
  }
  return edges;
}

function childrenIndex(people: GraphPerson[]): Map<string, GraphPerson[]> {
  const childrenOf = new Map<string, GraphPerson[]>();
  for (const p of people) {
    for (const pid of [p.fatherId, p.motherId]) {
      if (pid) childrenOf.set(pid, [...(childrenOf.get(pid) ?? []), p]);
    }
  }
  return childrenOf;
}

/** Spouse ids of a person: marriage rows plus the other parent of any shared child. */
function spousesOf(id: string, marriages: GraphMarriage[], childrenOf: Map<string, GraphPerson[]>): string[] {
  const out = new Set<string>();
  for (const m of marriages) {
    if (m.husbandId === id) out.add(m.wifeId);
    else if (m.wifeId === id) out.add(m.husbandId);
  }
  for (const c of childrenOf.get(id) ?? []) {
    if (c.fatherId === id && c.motherId) out.add(c.motherId);
    else if (c.motherId === id && c.fatherId) out.add(c.fatherId);
  }
  out.delete(id);
  return [...out];
}

/**
 * Builds nodes and edges around `focusId`:
 * - ancestors up to `up` generations,
 * - siblings of the focus person and of every ancestor (uncles and aunts),
 * - descendants down to `down` generations for the focus person and the focus siblings,
 * - spouses of everyone included, at the same level (spouse parents are not expanded).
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
  const childrenOf = childrenIndex(people);
  const siblingsOf = (x: GraphPerson) => {
    const out: GraphPerson[] = [];
    for (const pid of [x.fatherId, x.motherId]) {
      for (const c of pid ? childrenOf.get(pid) ?? [] : []) if (c.id !== x.id && !out.includes(c)) out.push(c);
    }
    return out;
  };

  // Ancestors, breadth first.
  const lineage: GraphPerson[] = [focus];
  let frontier = [focus];
  for (let d = 1; d <= up; d++) {
    const next: GraphPerson[] = [];
    for (const child of frontier) {
      for (const pid of [child.fatherId, child.motherId]) {
        const parent = pid ? byId.get(pid) : undefined;
        if (allowed(parent) && add(parent.id, -d)) next.push(parent);
      }
    }
    lineage.push(...next);
    frontier = next;
  }

  // Siblings of the focus person and of every ancestor.
  const focusSiblings: GraphPerson[] = [];
  for (const x of lineage) {
    for (const s of siblingsOf(x)) {
      if (allowed(s) && add(s.id, levels.get(x.id) as number) && x.id === focusId) focusSiblings.push(s);
    }
  }

  // Descendants of the focus person and of the focus siblings.
  frontier = [focus, ...focusSiblings];
  for (let d = 1; d <= down; d++) {
    const next: GraphPerson[] = [];
    for (const parent of frontier) {
      for (const child of childrenOf.get(parent.id) ?? []) {
        if (allowed(child) && add(child.id, (levels.get(parent.id) as number) + 1)) next.push(child);
      }
    }
    frontier = next;
  }

  // Spouses of everyone included so far, at the same level.
  for (const id of [...order]) {
    for (const sid of spousesOf(id, marriages, childrenOf)) {
      const spouse = byId.get(sid);
      if (allowed(spouse)) add(spouse.id, levels.get(id) as number);
    }
  }

  const included = new Set(order);
  const edges = buildEdges(people, marriages, included, order, byId);
  const nodes = order.map((id) => toNode(byId.get(id) as GraphPerson, byId, levels.get(id) as number, id === focusId));
  return { nodes, edges };
}

/**
 * Whole-family graph for the home chart: every given person (optionally restricted to `nodeIds`,
 * the others only serve as nasab label sources), no depth limit. Levels come from the topmost
 * ancestors (level 0): a child sits below its parents, spouses share a level.
 */
export function buildWholeGraph(
  people: GraphPerson[],
  marriages: GraphMarriage[],
  opts: { rootIds?: string[]; verifiedOnly?: boolean; nodeIds?: string[] } = {},
): FamilyGraph {
  const byId = new Map(people.map((p) => [p.id, p]));
  const roots = new Set(opts.rootIds ?? []);
  const only = opts.nodeIds ? new Set(opts.nodeIds) : null;
  const order = people
    .filter((p) => (!only || only.has(p.id)) && (!opts.verifiedOnly || p.status === "verified" || roots.has(p.id)))
    .map((p) => p.id);
  const included = new Set(order);
  const edges = buildEdges(people, marriages, included, order, byId);

  const level = new Map(order.map((id) => [id, 0]));
  for (let i = 0; i <= order.length + 1; i++) {
    let changed = false;
    for (const e of edges) {
      const a = level.get(e.source) as number;
      const b = level.get(e.target) as number;
      if (e.type === "parent") {
        if (b < a + 1) {
          level.set(e.target, a + 1);
          changed = true;
        }
      } else if (a !== b) {
        const m = Math.max(a, b);
        level.set(e.source, m);
        level.set(e.target, m);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const sorted = order
    .map((id, i) => ({ id, i, l: level.get(id) as number }))
    .sort((x, y) => x.l - y.l || x.i - y.i);
  const nodes = sorted.map(({ id, l }) => toNode(byId.get(id) as GraphPerson, byId, l, roots.has(id)));
  return { nodes, edges };
}

export const NODE_W = 170;
export const NODE_H = 72;
export const GAP_X = 30;
export const GAP_Y = 70;
/** Space between two spouse cards, where the marriage link is drawn. */
export const SPOUSE_GAP = 36;
const ROOT_GAP = 60;

export interface PositionedNode extends GraphNode {
  x: number;
  y: number;
}

/** Horizontal segment between two spouse cards at card mid-height (the "tali pernikahan"). */
export interface MarriageLink {
  /** Same id as the spouse edge. */
  id: string;
  husbandId: string;
  wifeId: string;
  marriageId?: string;
  implicit: boolean;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * One child hanging from its mother (or from the father when `fallback`).
 * `points` is the polyline: parent card bottom centre, down to the shared bus, along the bus,
 * down to the child card top centre. Siblings share the same bus y, so their lines merge.
 */
export interface ChildLink {
  /** Same id as the parent edge. */
  id: string;
  parentId: string;
  childId: string;
  role: "mother" | "father";
  fallback: boolean;
  busY: number;
  points: { x: number; y: number }[];
  /** SVG path data for `points` ("M x,y L x,y ..."). */
  path: string;
}

export interface Layout {
  nodes: PositionedNode[];
  marriageLinks: MarriageLink[];
  childLinks: ChildLink[];
  width: number;
  height: number;
}

interface Sub {
  /** Card x relative to the subtree's left edge. */
  items: Map<string, number>;
  width: number;
}

/**
 * Tidy tree layout. Spouses form a cluster of adjacent cards (a person with several spouses sits
 * between them). Each mother's children are centred beneath her card, subtree widths prevent
 * overlap, and a final per-row sweep guarantees no two cards in a row overlap.
 */
export function layoutGraph(graph: FamilyGraph): Layout {
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const index = new Map(graph.nodes.map((n, i) => [n.id, i]));
  const spouses = new Map<string, string[]>();
  const link = (a: string, b: string) => {
    spouses.set(a, [...(spouses.get(a) ?? []), b]);
    spouses.set(b, [...(spouses.get(b) ?? []), a]);
  };
  for (const e of graph.edges) {
    if (e.type === "spouse" && nodeById.has(e.source) && nodeById.has(e.target)) link(e.source, e.target);
  }
  const kids = new Map<string, string[]>();
  const hasParent = new Set<string>();
  for (const e of graph.edges) {
    if (e.type !== "parent" || !nodeById.has(e.source) || !nodeById.has(e.target)) continue;
    kids.set(e.source, [...(kids.get(e.source) ?? []), e.target]);
    hasParent.add(e.target);
  }

  // Clusters: connected spouse components, ordered so that a multi-spouse person sits in the middle.
  const clusterOf = new Map<string, string[]>();
  for (const n of graph.nodes) {
    if (clusterOf.has(n.id)) continue;
    const comp: string[] = [];
    const stack = [n.id];
    const seen = new Set([n.id]);
    while (stack.length) {
      const id = stack.pop() as string;
      comp.push(id);
      for (const s of spouses.get(id) ?? []) {
        if (!seen.has(s) && nodeById.get(s)?.level === nodeById.get(id)?.level) {
          seen.add(s);
          stack.push(s);
        }
      }
    }
    comp.sort((a, b) => (index.get(a) as number) - (index.get(b) as number));
    const ordered = orderCluster(comp, spouses, nodeById, index);
    for (const id of ordered) clusterOf.set(id, ordered);
  }

  const placed = new Set<string>();
  const subtree = (cluster: string[]): Sub => {
    for (const id of cluster) placed.add(id);
    // Per member: the child subtrees hanging from that member.
    const groups = cluster.map((m) => {
      const subs: { sub: Sub; childId: string }[] = [];
      for (const cid of kids.get(m) ?? []) {
        const cc = clusterOf.get(cid) as string[];
        if (placed.has(cid) || cc.some((x) => placed.has(x))) continue;
        subs.push({ sub: subtree(cc), childId: cid });
      }
      let cursor = 0;
      const items = new Map<string, number>();
      let first = 0;
      let last = 0;
      subs.forEach((s, i) => {
        for (const [id, x] of s.sub.items) items.set(id, cursor + x);
        const cx = cursor + (s.sub.items.get(s.childId) as number) + NODE_W / 2;
        if (i === 0) first = cx;
        last = cx;
        cursor += s.sub.width + GAP_X;
      });
      const width = subs.length ? cursor - GAP_X : 0;
      return { items, width, center: (first + last) / 2, has: subs.length > 0 };
    });

    const items = new Map<string, number>();
    let cardLeft = 0;
    let groupRight = -Infinity;
    cluster.forEach((m, i) => {
      const g = groups[i];
      let cardX = cardLeft;
      if (g.has) {
        const left = Math.max(groupRight + GAP_X, cardLeft + NODE_W / 2 - g.center);
        cardX = left + g.center - NODE_W / 2;
        for (const [id, x] of g.items) items.set(id, left + x);
        groupRight = left + g.width;
      }
      items.set(m, cardX);
      cardLeft = cardX + NODE_W + SPOUSE_GAP;
    });
    return normalize(items);
  };

  // A cluster is a root only when none of its members hangs from a parent in the graph.
  const rootsList = graph.nodes
    .filter((n) => !(clusterOf.get(n.id) as string[]).some((m) => hasParent.has(m)))
    .map((n) => n.id);
  const all: Sub[] = [];
  const runRoot = (id: string) => {
    const cc = clusterOf.get(id) as string[];
    if (cc.some((x) => placed.has(x))) return;
    all.push(subtree(cc));
  };
  for (const id of rootsList) runRoot(id);
  // Anything left over (parent cycles in bad data) becomes its own root.
  for (const n of graph.nodes) runRoot(n.id);

  const xs = new Map<string, number>();
  let cursor = 0;
  for (const s of all) {
    for (const [id, x] of s.items) xs.set(id, cursor + x);
    cursor += s.width + ROOT_GAP;
  }

  const levelKeys = [...new Set(graph.nodes.map((n) => n.level))].sort((a, b) => a - b);
  const minLevel = levelKeys[0] ?? 0;
  const yOf = (level: number) => (level - minLevel) * (NODE_H + GAP_Y);

  // Final sweep: no overlapping cards in a row.
  const rows = new Map<number, string[]>();
  for (const n of graph.nodes) rows.set(n.level, [...(rows.get(n.level) ?? []), n.id]);
  for (const ids of rows.values()) {
    ids.sort((a, b) => (xs.get(a) as number) - (xs.get(b) as number) || (index.get(a) as number) - (index.get(b) as number));
    for (let i = 1; i < ids.length; i++) {
      const min = (xs.get(ids[i - 1]) as number) + NODE_W + 10;
      if ((xs.get(ids[i]) as number) < min) xs.set(ids[i], min);
    }
  }
  const minX = Math.min(0, ...xs.values());
  const nodes: PositionedNode[] = graph.nodes.map((n) => ({ ...n, x: (xs.get(n.id) as number) - minX, y: yOf(n.level) }));
  const pos = new Map(nodes.map((n) => [n.id, n]));

  const marriageLinks: MarriageLink[] = [];
  const childLinks: ChildLink[] = [];
  for (const e of graph.edges) {
    const a = pos.get(e.source);
    const b = pos.get(e.target);
    if (!a || !b) continue;
    if (e.type === "spouse") {
      const [l, r] = a.x <= b.x ? [a, b] : [b, a];
      marriageLinks.push({
        id: e.id,
        husbandId: e.source,
        wifeId: e.target,
        marriageId: e.marriageId,
        implicit: !!e.implicit,
        x1: l.x + NODE_W,
        y1: l.y + NODE_H / 2,
        x2: r.x,
        y2: r.y + NODE_H / 2,
      });
    } else {
      const px = a.x + NODE_W / 2;
      const py = a.y + NODE_H;
      const cx = b.x + NODE_W / 2;
      const cy = b.y;
      const busY = py + GAP_Y / 2;
      const points = [
        { x: px, y: py },
        { x: px, y: busY },
        { x: cx, y: busY },
        { x: cx, y: cy },
      ];
      childLinks.push({
        id: e.id,
        parentId: e.source,
        childId: e.target,
        role: e.role ?? "mother",
        fallback: !!e.fallback,
        busY,
        points,
        path: points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" "),
      });
    }
  }

  const width = nodes.length ? Math.max(...nodes.map((n) => n.x + NODE_W)) : 0;
  const height = levelKeys.length * NODE_H + Math.max(0, levelKeys.length - 1) * GAP_Y;
  return { nodes, marriageLinks, childLinks, width: Math.max(width, nodes.length ? NODE_W : 0), height };
}

function normalize(items: Map<string, number>): Sub {
  let min = Infinity;
  let max = -Infinity;
  for (const x of items.values()) {
    min = Math.min(min, x);
    max = Math.max(max, x + NODE_W);
  }
  const out = new Map<string, number>();
  for (const [id, x] of items) out.set(id, x - min);
  return { items: out, width: max - min };
}

/**
 * Orders a spouse cluster left to right. The person with the most spouses is the pivot and is
 * placed between them (alternating sides); for a single couple the husband comes first.
 */
function orderCluster(
  comp: string[],
  spouses: Map<string, string[]>,
  nodeById: Map<string, GraphNode>,
  index: Map<string, number>,
): string[] {
  if (comp.length === 1) return comp;
  const inComp = new Set(comp);
  const nbrs = (id: string) =>
    (spouses.get(id) ?? []).filter((s) => inComp.has(s)).sort((a, b) => (index.get(a) as number) - (index.get(b) as number));
  let pivot = comp[0];
  for (const id of comp) if (nbrs(id).length > nbrs(pivot).length) pivot = id;
  if (comp.length === 2) {
    const other = comp.find((x) => x !== pivot) as string;
    return nodeById.get(pivot)?.gender === "P" && nodeById.get(other)?.gender === "L" ? [other, pivot] : [pivot, other];
  }
  const left: string[] = [];
  const right: string[] = [];
  const seen = new Set([pivot]);
  const grow = (id: string, side: string[], outward: "left" | "right") => {
    for (const s of nbrs(id)) {
      if (seen.has(s)) continue;
      seen.add(s);
      if (outward === "left") side.unshift(s);
      else side.push(s);
      grow(s, side, outward);
    }
  };
  nbrs(pivot).forEach((s, i) => {
    if (seen.has(s)) return;
    seen.add(s);
    const toLeft = i % 2 === 0;
    const side = toLeft ? left : right;
    if (toLeft) side.unshift(s);
    else side.push(s);
    grow(s, side, toLeft ? "left" : "right");
  });
  // Put the first spouse on the left when there are two, so wife1 - husband - wife2 reads in order.
  return [...left, pivot, ...right];
}
