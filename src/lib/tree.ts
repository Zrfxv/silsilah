import { prisma } from "@/lib/db";
import type { Actor } from "@/lib/policy";
import { maskGraphPeople, type VisibilityFields } from "@/lib/visibility";
import { loadLinks } from "@/lib/services/common";
import { buildGraph, buildWholeGraph, clampDepth, type FamilyGraph, type GraphPerson } from "@/lib/graph";

/** Upper bound of persons loaded for the superadmin "all" scope of the home chart. */
export const WHOLE_GRAPH_CAP = 3000;

const personSelect = {
  id: true,
  fullName: true,
  gender: true,
  fatherId: true,
  motherId: true,
  status: true,
  photo: true,
  birthDate: true,
  deathDate: true,
  familyId: true,
  createdBy: true,
  updatedBy: true,
} as const;

type Loaded = GraphPerson & VisibilityFields;

const year = (d: Date | null) => (d ? String(d.getUTCFullYear()) : null);

/**
 * Loads the given ids, their spouses and the fathers needed for nasab labels, masks people the
 * actor may not view and returns them with the marriages among the loaded set.
 */
async function loadPeople(actor: Actor, ids: string[]) {
  const marriages = await prisma.marriage.findMany({
    where: { OR: [{ husbandId: { in: ids } }, { wifeId: { in: ids } }] },
    select: { id: true, husbandId: true, wifeId: true, status: true, startDate: true, createdAt: true },
  });
  const spouseIds = marriages.flatMap((m) => [m.husbandId, m.wifeId]);
  const nodeIds = [...new Set([...ids, ...spouseIds])];
  const rows = await prisma.person.findMany({ where: { id: { in: nodeIds } }, select: personSelect });
  // Parents of loaded people that are not loaded yet: fathers give nasab labels, and a missing
  // father or mother is the co-parent (implicit spouse) of a loaded person.
  const known = new Set(rows.map((p) => p.id));
  const missing = [...new Set(rows.flatMap((p) => [p.fatherId, p.motherId]).filter((f): f is string => !!f && !known.has(f)))];
  const extra = missing.length ? await prisma.person.findMany({ where: { id: { in: missing } }, select: personSelect }) : [];
  const loaded: Loaded[] = [...rows, ...extra].map(({ birthDate, deathDate, ...p }) => ({
    ...p,
    birthYear: year(birthDate),
    deathYear: year(deathDate),
  }));
  // Unverified people the actor may not view are anonymized (name, photo and years) before the graph is built.
  const people = maskGraphPeople(actor, loaded, await loadLinks());
  return { people, marriages, nodeIds: [...nodeIds, ...extra.map((p) => p.id)] };
}

/**
 * Loads the neighbourhood of a person with recursive CTEs (parameterized, depth capped):
 * ancestors up to `up`, siblings of the focus and of every ancestor, descendants of the focus
 * and of the focus siblings down to `down`. Spouses are added afterwards.
 */
export async function getFamilyGraph(
  actor: Actor,
  personId: string,
  up = 2,
  down = 2,
  verifiedOnly = false,
): Promise<FamilyGraph> {
  const upN = clampDepth(up);
  const downN = clampDepth(down);
  const idRows = await prisma.$queryRaw<{ id: string }[]>`
    WITH RECURSIVE anc(id, depth) AS (
      SELECT ${personId}::text, 0
      UNION
      SELECT p.id, a.depth + 1
      FROM anc a
      JOIN "Person" c ON c.id = a.id
      JOIN "Person" p ON p.id IN (c."fatherId", c."motherId")
      WHERE a.depth < ${upN}::int
    ), sib AS (
      SELECT s.id
      FROM anc a
      JOIN "Person" x ON x.id = a.id
      JOIN "Person" s ON s.id <> x.id
        AND ((x."fatherId" IS NOT NULL AND s."fatherId" = x."fatherId")
          OR (x."motherId" IS NOT NULL AND s."motherId" = x."motherId"))
    ), sibf AS (
      SELECT s.id
      FROM "Person" x
      JOIN "Person" s ON s.id <> x.id
        AND ((x."fatherId" IS NOT NULL AND s."fatherId" = x."fatherId")
          OR (x."motherId" IS NOT NULL AND s."motherId" = x."motherId"))
      WHERE x.id = ${personId}::text
    ), des(id, depth) AS (
      SELECT r.id, 0
      FROM (SELECT ${personId}::text AS id UNION SELECT id FROM sibf) r
      UNION
      SELECT c.id, d.depth + 1
      FROM des d
      JOIN "Person" c ON c."fatherId" = d.id OR c."motherId" = d.id
      WHERE d.depth < ${downN}::int
    )
    SELECT id FROM anc UNION SELECT id FROM sib UNION SELECT id FROM des`;
  const ids = idRows.map((r) => r.id);
  if (ids.length === 0) return { nodes: [], edges: [] };

  const { people, marriages } = await loadPeople(actor, ids);
  // Extra fathers are only label sources; buildGraph limits nodes by traversal itself.
  return buildGraph(people, marriages, personId, { up: upN, down: downN, verifiedOnly });
}

export type WholeScope = "mine" | "all";

export interface WholeFamilyGraph extends FamilyGraph {
  /** True when the "all" scope hit WHOLE_GRAPH_CAP and only part of the data is shown. */
  truncated: boolean;
}

/**
 * Graph for the home chart. "mine": every ancestor of the actor's person, then all descendants of
 * those ancestors, plus spouses. "all" is for superadmin only (others get "mine"), capped at
 * WHOLE_GRAPH_CAP persons.
 */
export async function getWholeFamilyGraph(
  actor: Actor,
  opts: { scope?: WholeScope; verifiedOnly?: boolean } = {},
): Promise<WholeFamilyGraph> {
  const scope: WholeScope = opts.scope === "all" && actor.role === "superadmin" ? "all" : "mine";
  const verifiedOnly = opts.verifiedOnly ?? false;
  let ids: string[];
  let truncated = false;
  if (scope === "all") {
    const rows = await prisma.person.findMany({ select: { id: true }, orderBy: { id: "asc" }, take: WHOLE_GRAPH_CAP + 1 });
    truncated = rows.length > WHOLE_GRAPH_CAP;
    ids = rows.slice(0, WHOLE_GRAPH_CAP).map((r) => r.id);
  } else {
    if (!actor.personId) return { nodes: [], edges: [], truncated: false };
    // UNION (not UNION ALL) removes repeated rows, so bad cyclic data still terminates.
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      WITH RECURSIVE anc(id) AS (
        SELECT ${actor.personId}::text
        UNION
        SELECT p.id
        FROM anc a
        JOIN "Person" c ON c.id = a.id
        JOIN "Person" p ON p.id IN (c."fatherId", c."motherId")
      ), des(id) AS (
        SELECT id FROM anc
        UNION
        SELECT c.id
        FROM des d
        JOIN "Person" c ON c."fatherId" = d.id OR c."motherId" = d.id
      )
      SELECT id FROM des`;
    ids = rows.map((r) => r.id);
  }
  if (ids.length === 0) return { nodes: [], edges: [], truncated };
  const { people, marriages, nodeIds } = await loadPeople(actor, ids);
  const graph = buildWholeGraph(people, marriages, { rootIds: actor.personId ? [actor.personId] : [], verifiedOnly, nodeIds });
  return { ...graph, truncated };
}
