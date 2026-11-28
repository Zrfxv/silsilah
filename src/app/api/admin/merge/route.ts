import { mergePersons, mergeSchema } from "@/lib/services/admin";
import { getActor, handle, readJson } from "@/lib/services/common";

export function POST(req: Request) {
  return handle(async () => mergePersons(await getActor(), mergeSchema.parse(await readJson(req))));
}
