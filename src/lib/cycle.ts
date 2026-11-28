import { prisma } from "@/lib/db";

export const MAX_DEPTH = 100;

/**
 * Pure helper: would making `parentId` a parent of `childId` create an ancestry cycle?
 * True when parentId is childId or a descendant of childId, i.e. childId is among
 * parentId's ancestors. `getParents` returns the known parent ids of a person.
 */
export function wouldCreateCycleIn(
  childId: string,
  parentId: string,
  getParents: (id: string) => string[],
): boolean {
  if (childId === parentId) return true;
  const seen = new Set<string>();
  const stack = [parentId];
  let steps = 0;
  while (stack.length) {
    const id = stack.pop() as string;
    if (id === childId) return true;
    if (seen.has(id) || ++steps > 100000) continue;
    seen.add(id);
    stack.push(...getParents(id));
  }
  return false;
}

/** DB check using a parameterized recursive query over ancestors of `parentId`. */
export async function wouldCreateCycle(childId: string, parentId: string): Promise<boolean> {
  if (childId === parentId) return true;
  const rows = await prisma.$queryRaw<{ found: boolean }[]>`
    WITH RECURSIVE ancestors(id, depth) AS (
      SELECT ${parentId}::text, 0
      UNION
      SELECT p.id, a.depth + 1
      FROM ancestors a
      JOIN "Person" c ON c.id = a.id
      JOIN "Person" p ON p.id IN (c."fatherId", c."motherId")
      WHERE a.depth < ${MAX_DEPTH}
    )
    SELECT EXISTS (SELECT 1 FROM ancestors WHERE id = ${childId}) AS found`;
  return rows[0]?.found === true;
}
