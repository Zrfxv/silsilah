import { deleteMarriage } from "@/lib/services/persons";
import { getActor, handle } from "@/lib/services/common";

export function DELETE(_req: Request, { params }: { params: Promise<{ id: string; marriageId: string }> }) {
  return handle(async () => {
    const actor = await getActor();
    const { id, marriageId } = await params;
    return deleteMarriage(actor, id, marriageId);
  });
}
