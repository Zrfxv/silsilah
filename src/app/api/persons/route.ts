import { createPersonSchema } from "@/lib/schemas";
import { createPerson, listVisiblePersons } from "@/lib/services/persons";
import { getActor, handle, readJson } from "@/lib/services/common";

export function GET() {
  return handle(async () => {
    const actor = await getActor();
    return listVisiblePersons(actor);
  });
}

export function POST(req: Request) {
  return handle(async () => {
    const actor = await getActor();
    const input = createPersonSchema.parse(await readJson(req));
    return createPerson(actor, input);
  }, 201);
}
