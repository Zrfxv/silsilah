import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import type { Actor, PersonLink } from "@/lib/policy";
import { kinshipOf } from "@/lib/policy";

export class ServiceError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public data?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export async function getActor(): Promise<Actor> {
  const session = await auth();
  if (!session?.userId) throw new ServiceError(401, "Tidak diizinkan");
  // Role and person come from the DB so promotions and demotions apply without re-login.
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { personId: true, role: true, familyAdmins: { select: { familyId: true } } },
  });
  if (!user) throw new ServiceError(401, "Tidak diizinkan");
  return {
    userId: session.userId,
    personId: user.personId,
    role: user.role,
    adminFamilyIds: user.familyAdmins.map((a) => a.familyId),
  };
}

export async function loadLinks(): Promise<Map<string, PersonLink>> {
  const rows = await prisma.person.findMany({ select: { id: true, fatherId: true, motherId: true } });
  return new Map(rows.map((r) => [r.id, r]));
}

export async function kinOf(actor: Actor, targetId: string) {
  return kinshipOf(actor.personId, targetId, await loadLinks());
}

export async function audit(
  actor: Actor,
  action: string,
  entityType: string,
  entityId: string | null,
  data?: unknown,
) {
  await prisma.auditLog.create({
    data: {
      userId: actor.userId,
      action,
      entityType,
      entityId,
      data: data === undefined ? undefined : JSON.parse(JSON.stringify(data)),
    },
  });
}

export async function handle(fn: () => Promise<unknown>, successStatus = 200): Promise<NextResponse> {
  try {
    return NextResponse.json(await fn(), { status: successStatus });
  } catch (e) {
    if (e instanceof ServiceError) {
      return NextResponse.json({ error: e.message, ...(e.code ? { code: e.code } : {}), ...e.data }, { status: e.status });
    }
    if (e instanceof ZodError) {
      return NextResponse.json({ error: e.issues[0]?.message ?? "Data tidak valid" }, { status: 400 });
    }
    console.error(e);
    return NextResponse.json({ error: "Terjadi kesalahan pada server" }, { status: 500 });
  }
}

export async function readJson(req: Request): Promise<unknown> {
  const body = await req.json().catch(() => null);
  if (body === null || typeof body !== "object") throw new ServiceError(400, "Data tidak valid");
  return body;
}
