import { prisma } from "@/lib/db";
import { createPersonSchema } from "@/lib/schemas";
import { createPerson } from "@/lib/services/persons";
import { getActor, handle, readJson } from "@/lib/services/common";

export function GET() {
  return handle(async () => {
    await getActor();
    return prisma.person.findMany({ orderBy: { fullName: "asc" }, include: { father: { select: { id: true, fullName: true } } } });
  });
}

export function POST(req: Request) {
  return handle(async () => {
    const actor = await getActor();
    const input = createPersonSchema.parse(await readJson(req));
    return createPerson(actor, input);
  }, 201);
}
