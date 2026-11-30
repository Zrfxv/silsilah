import { prisma } from "@/lib/db";
import { createFamily, familySchema } from "@/lib/services/admin";
import { ServiceError, getActor, handle, readJson } from "@/lib/services/common";

export function GET() {
  return handle(async () => {
    const actor = await getActor();
    if (actor.role !== "superadmin") throw new ServiceError(403, "Hanya superadmin yang diizinkan");
    return prisma.family.findMany({ orderBy: { name: "asc" }, include: { admins: { include: { user: { select: { id: true, email: true } } } } } });
  });
}

export function POST(req: Request) {
  return handle(async () => createFamily(await getActor(), familySchema.parse(await readJson(req))), 201);
}
