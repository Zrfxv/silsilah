import { prisma } from "@/lib/db";
import { layoutGraph, type FamilyGraph, type Layout } from "@/lib/graph";
import { availableAdditions, spouseIdsOf } from "@/lib/paths";
import { kinshipOf, type Actor } from "@/lib/policy";
import { loadLinks } from "@/lib/services/common";

/**
 * Fills GraphNode.add for every node with the SAME pure rules the server enforces on write
 * (availableAdditions), then lays the graph out. Result is plain data for the client chart.
 */
export async function buildChartLayout(actor: Actor, graph: FamilyGraph): Promise<Layout> {
  if (graph.nodes.length === 0) return layoutGraph(graph);
  const ids = graph.nodes.map((n) => n.id);
  const [rows, marriages, links] = await Promise.all([
    prisma.person.findMany({ where: { id: { in: ids } }, select: { id: true, familyId: true, fatherId: true, motherId: true, gender: true } }),
    prisma.marriage.findMany({
      where: { OR: [{ husbandId: { in: ids } }, { wifeId: { in: ids } }] },
      select: { husbandId: true, wifeId: true },
    }),
    loadLinks(),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const marriagesOf = new Map<string, { husbandId: string; wifeId: string }[]>();
  for (const m of marriages) {
    for (const pid of [m.husbandId, m.wifeId]) marriagesOf.set(pid, [...(marriagesOf.get(pid) ?? []), m]);
  }
  const childrenOf = new Map<string, { fatherId: string | null; motherId: string | null }[]>();
  for (const l of links.values()) {
    for (const pid of [l.fatherId, l.motherId]) {
      if (pid) childrenOf.set(pid, [...(childrenOf.get(pid) ?? []), l]);
    }
  }
  const nodes = graph.nodes.map((n) => {
    const row = byId.get(n.id);
    if (!row) return n;
    const spouseCount = spouseIdsOf(n.id, marriagesOf.get(n.id) ?? [], childrenOf.get(n.id) ?? []).length;
    const kin = kinshipOf(actor.personId, n.id, links);
    return { ...n, add: availableAdditions(actor, row, kin, { spouseCount }) };
  });
  return layoutGraph({ ...graph, nodes });
}
