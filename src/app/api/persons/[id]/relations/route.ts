import { relationSchema } from "@/lib/schemas";
import { addRelation } from "@/lib/services/persons";
import { getActor, handle, readJson } from "@/lib/services/common";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const actor = await getActor();
    const { id } = await params;
    const { type, person } = relationSchema.parse(await readJson(req));
    return addRelation(actor, id, type, person);
  }, 201);
}
