import { updatePersonSchema } from "@/lib/schemas";
import { deletePerson, getPersonDetail, updatePerson } from "@/lib/services/persons";
import { ServiceError, getActor, handle, readJson } from "@/lib/services/common";

type Ctx = { params: Promise<{ id: string }> };

export function GET(_req: Request, { params }: Ctx) {
  return handle(async () => {
    const actor = await getActor();
    const { id } = await params;
    const detail = await getPersonDetail(actor, id);
    if (!detail) throw new ServiceError(404, "Orang tidak ditemukan");
    const { person, father, mother, children, spouses } = detail;
    return { ...person, father, mother, children, spouses };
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
