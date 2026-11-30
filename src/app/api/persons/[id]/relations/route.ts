import { relationSchema } from "@/lib/schemas";
import { addRelation } from "@/lib/services/persons";
import { getActor, handle, readJson } from "@/lib/services/common";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const actor = await getActor();
    const { id } = await params;
    return addRelation(actor, id, relationSchema.parse(await readJson(req)));
  }, 201);
}
