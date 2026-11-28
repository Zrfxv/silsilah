import { prisma } from "@/lib/db";
import { updatePersonSchema } from "@/lib/schemas";
import { deletePerson, updatePerson } from "@/lib/services/persons";
import { ServiceError, getActor, handle, readJson } from "@/lib/services/common";

type Ctx = { params: Promise<{ id: string }> };

export function GET(_req: Request, { params }: Ctx) {
  return handle(async () => {
    await getActor();
    const { id } = await params;
    const person = await prisma.person.findUnique({
      where: { id },
      include: { father: true, mother: true, husbandIn: true, wifeIn: true },
    });
    if (!person) throw new ServiceError(404, "Orang tidak ditemukan");
    return person;
  });
}

export function PATCH(req: Request, { params }: Ctx) {
  return handle(async () => {
    const actor = await getActor();
    const { id } = await params;
    return updatePerson(actor, id, updatePersonSchema.parse(await readJson(req)));
  });
}

export function DELETE(_req: Request, { params }: Ctx) {
  return handle(async () => {
    const actor = await getActor();
    const { id } = await params;
    return deletePerson(actor, id);
  });
}
