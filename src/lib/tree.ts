import { prisma } from "@/lib/db";
import type { Actor } from "@/lib/policy";
import { maskGraphPeople, type VisibilityFields } from "@/lib/visibility";
import { loadLinks } from "@/lib/services/common";
import { buildGraph, clampDepth, type FamilyGraph, type GraphPerson } from "@/lib/graph";

/**
 * Loads the neighbourhood of a person with recursive CTEs (parameterized, depth capped)
 * and builds the nodes/edges graph.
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
    ), des(id, depth) AS (
      SELECT ${personId}::text, 0
      UNION
      SELECT c.id, d.depth + 1
      FROM des d
      JOIN "Person" c ON c."fatherId" = d.id OR c."motherId" = d.id
      WHERE d.depth < ${downN}::int
    )
    SELECT id FROM anc UNION SELECT id FROM des`;
  const ids = idRows.map((r) => r.id);
  if (ids.length === 0) return { nodes: [], edges: [] };

  const marriages = await prisma.marriage.findMany({
    where: { OR: [{ husbandId: { in: ids } }, { wifeId: { in: ids } }] },
    select: { id: true, husbandId: true, wifeId: true },
  });
  const spouseIds = marriages.flatMap((m) => [m.husbandId, m.wifeId]);
  const people = await prisma.person.findMany({
    where: { id: { in: [...new Set([...ids, ...spouseIds])] } },
    select: { id: true, fullName: true, gender: true, fatherId: true, motherId: true, status: true, photo: true, familyId: true, createdBy: true, updatedBy: true },
  });
  // Father records are needed for nasab labels even when outside the depth window.
  const known = new Set(people.map((p) => p.id));
  const missingFathers = [...new Set(people.map((p) => p.fatherId).filter((f): f is string => !!f && !known.has(f)))];
  const extra: (GraphPerson & VisibilityFields)[] = missingFathers.length
    ? await prisma.person.findMany({
        where: { id: { in: missingFathers } },
        select: { id: true, fullName: true, gender: true, fatherId: true, motherId: true, status: true, photo: true, familyId: true, createdBy: true, updatedBy: true },
      })
    : [];
  // Unverified people the actor may not view are anonymized before the graph is built.
  const all = maskGraphPeople(actor, [...people, ...extra], await loadLinks());
  // Extra fathers are only label sources; buildGraph limits nodes by depth itself.
  return buildGraph(all, marriages, personId, { up: upN, down: downN, verifiedOnly });
}
