import { z } from "zod";
import { prisma } from "@/lib/db";
import { MAX_GENERATIONS } from "@/lib/graph";
import { getFamilyGraph } from "@/lib/tree";
import { ServiceError, getActor, handle } from "@/lib/services/common";

type Ctx = { params: Promise<{ id: string }> };

const depth = (fallback: number) =>
  z.coerce.number().int().catch(fallback).transform((n) => Math.min(MAX_GENERATIONS, Math.max(0, n)));

const querySchema = z.object({
  up: depth(2),
  down: depth(2),
  verifiedOnly: z.enum(["true", "false", "1", "0"]).catch("false").transform((v) => v === "true" || v === "1"),
});

export function GET(req: Request, { params }: Ctx) {
  return handle(async () => {
    const actor = await getActor();
    const { id } = await params;
    const sp = new URL(req.url).searchParams;
    const q = querySchema.parse({
      up: sp.get("up") ?? undefined,
      down: sp.get("down") ?? undefined,
      verifiedOnly: sp.get("verifiedOnly") ?? undefined,
    });
    const exists = await prisma.person.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw new ServiceError(404, "Orang tidak ditemukan");
    return getFamilyGraph(actor, id, q.up, q.down, q.verifiedOnly);
  });
}
