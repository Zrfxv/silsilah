import { z } from "zod";
import { assignAdminSchema, assignFamilyAdmin, removeFamilyAdmin } from "@/lib/services/admin";
import { getActor, handle, readJson } from "@/lib/services/common";

type Ctx = { params: Promise<{ id: string }> };

export function POST(req: Request, { params }: Ctx) {
  return handle(async () => {
    const actor = await getActor();
    const { id } = await params;
    return assignFamilyAdmin(actor, id, assignAdminSchema.parse(await readJson(req)));
  }, 201);
}

export function DELETE(req: Request, { params }: Ctx) {
  return handle(async () => {
    const actor = await getActor();
    const { id } = await params;
    const { userId } = z.object({ userId: z.string().min(1) }).parse(await readJson(req));
    return removeFamilyAdmin(actor, id, userId);
  });
}
