import { duplicatesQuerySchema } from "@/lib/schemas";
import { findDuplicateCandidates } from "@/lib/services/persons";
import { getActor, handle } from "@/lib/services/common";

export function GET(req: Request) {
  return handle(async () => {
    const actor = await getActor();
    const sp = new URL(req.url).searchParams;
    const q = duplicatesQuerySchema.parse({
      name: sp.get("name") ?? "",
      fatherName: sp.get("fatherName"),
      gender: sp.get("gender") || null,
    });
    return findDuplicateCandidates(actor, { fullName: q.name, fatherName: q.fatherName, gender: q.gender });
  });
}
