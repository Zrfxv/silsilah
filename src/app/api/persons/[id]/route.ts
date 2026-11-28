import { prisma } from "@/lib/db";
import { updatePersonSchema } from "@/lib/schemas";
import { canViewPerson, kinshipOf } from "@/lib/policy";
import { deletePerson, redactPerson, updatePerson } from "@/lib/services/persons";
import { ServiceError, getActor, handle, loadLinks, readJson } from "@/lib/services/common";

type Ctx = { params: Promise<{ id: string }> };

export function GET(_req: Request, { params }: Ctx) {
  return handle(async () => {
    const actor = await getActor();
    const { id } = await params;
    const person = await prisma.person.findUnique({
      where: { id },
      include: { father: true, mother: true, husbandIn: true, wifeIn: true },
    });
    if (!person) throw new ServiceError(404, "Orang tidak ditemukan");
    const kin = kinshipOf(actor.personId, id, await loadLinks());
    if (!canViewPerson(actor, person, kin)) throw new ServiceError(404, "Orang tidak ditemukan");
    return redactPerson(actor, person, kin);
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
