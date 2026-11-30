import { prisma } from "@/lib/db";
import { marriageSchema } from "@/lib/schemas";
import { addMarriage } from "@/lib/services/persons";
import { getActor, handle, readJson } from "@/lib/services/common";

type Ctx = { params: Promise<{ id: string }> };

export function GET(_req: Request, { params }: Ctx) {
  return handle(async () => {
    await getActor();
    const { id } = await params;
    return prisma.marriage.findMany({ where: { OR: [{ husbandId: id }, { wifeId: id }] } });
  });
}

export function POST(req: Request, { params }: Ctx) {
  return handle(async () => {
    const actor = await getActor();
    const { id } = await params;
    return addMarriage(actor, id, marriageSchema.parse(await readJson(req)));
  }, 201);
}
