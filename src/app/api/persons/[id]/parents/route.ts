import { z } from "zod";
import { setParent } from "@/lib/services/persons";
import { getActor, handle, readJson } from "@/lib/services/common";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const actor = await getActor();
    const { id } = await params;
    const { parentId } = z.object({ parentId: z.string().min(1) }).parse(await readJson(req));
    return setParent(actor, id, parentId);
  });
}
