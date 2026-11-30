import { resendSetupSchema } from "@/lib/schemas";
import { resendPasswordSetup } from "@/lib/services/persons";
import { getActor, handle, readJson } from "@/lib/services/common";

export function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const actor = await getActor();
    const { id } = await params;
    const body = resendSetupSchema.parse(await readJson(req));
    return resendPasswordSetup(actor, id, body.email);
  });
}
