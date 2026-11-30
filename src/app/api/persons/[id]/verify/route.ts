import { verifySchema } from "@/lib/schemas";
import { verifyPerson } from "@/lib/services/persons";
import { getActor, handle, readJson } from "@/lib/services/common";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const actor = await getActor();
    const { id } = await params;
    const { action, note } = verifySchema.parse(await readJson(req));
    return verifyPerson(actor, id, action, note);
  });
}
