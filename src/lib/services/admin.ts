import { z } from "zod";
import { prisma } from "@/lib/db";
import { wouldCreateCycleIn } from "@/lib/cycle";
import { findParentConflict } from "@/lib/merge";
import type { Actor } from "@/lib/policy";
import { uploadDir } from "@/lib/photo";
import { deletePhotoFile } from "@/lib/photo-store";
import { ServiceError, audit, loadLinks } from "./common";

export const familySchema = z.object({ name: z.string().trim().min(1, "Nama keluarga wajib diisi").max(200) });
export const assignAdminSchema = z.object({ email: z.string().trim().toLowerCase().email("Email tidak valid") });
export const mergeSchema = z.object({
  keepId: z.string().min(1, "ID yang dipertahankan wajib diisi"),
  dropId: z.string().min(1, "ID duplikat wajib diisi"),
});

function requireSuperadmin(actor: Actor) {
  if (actor.role !== "superadmin") throw new ServiceError(403, "Hanya superadmin yang diizinkan");
}

export async function createFamily(actor: Actor, input: z.output<typeof familySchema>) {
  requireSuperadmin(actor);
  const family = await prisma.family.create({ data: { name: input.name } });
  await audit(actor, "family.create", "Family", family.id, { name: family.name });
  return family;
}

/** Superadmin assigns a family admin. The user's role is raised from member to family_admin. */
export async function assignFamilyAdmin(actor: Actor, familyId: string, input: z.output<typeof assignAdminSchema>) {
  requireSuperadmin(actor);
  const family = await prisma.family.findUnique({ where: { id: familyId } });
  if (!family) throw new ServiceError(404, "Keluarga tidak ditemukan");
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user) throw new ServiceError(404, "Pengguna dengan email tersebut tidak ditemukan");
  const link = await prisma.$transaction(async (tx) => {
    if (user.role === "member") await tx.user.update({ where: { id: user.id }, data: { role: "family_admin" } });
    return tx.familyAdmin.upsert({
      where: { familyId_userId: { familyId, userId: user.id } },
      create: { familyId, userId: user.id },
      update: {},
    });
  });
  await audit(actor, "family.admin.assign", "Family", familyId, { userId: user.id, email: user.email });
  return link;
}

export async function removeFamilyAdmin(actor: Actor, familyId: string, userId: string) {
  requireSuperadmin(actor);
  await prisma.$transaction(async (tx) => {
    await tx.familyAdmin.deleteMany({ where: { familyId, userId } });
    const left = await tx.familyAdmin.count({ where: { userId } });
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (left === 0 && user?.role === "family_admin") await tx.user.update({ where: { id: userId }, data: { role: "member" } });
  });
  await audit(actor, "family.admin.remove", "Family", familyId, { userId });
  return { ok: true };
}

/**
 * Merges a duplicate person (`dropId`) into `keepId`: repoints parent links, marriages,
 * verification history and login user, then deletes the duplicate. Superadmin only.
 */
export async function mergePersons(actor: Actor, input: z.output<typeof mergeSchema>) {
  requireSuperadmin(actor);
  const { keepId, dropId } = input;
  if (keepId === dropId) throw new ServiceError(400, "Tidak dapat menggabungkan orang yang sama");
  const [keep, drop] = await Promise.all([
    prisma.person.findUnique({ where: { id: keepId }, include: { user: true } }),
    prisma.person.findUnique({ where: { id: dropId }, include: { user: true } }),
  ]);
  if (!keep || !drop) throw new ServiceError(404, "Orang tidak ditemukan");
  if (keep.gender !== drop.gender) throw new ServiceError(400, "Jenis kelamin harus sama");
  if (keep.user && drop.user) throw new ServiceError(409, "Kedua orang sudah punya akun login");

  // Reject merges of people in a direct ancestry line (would create a cycle).
  const links = await loadLinks();
  const parents = (id: string) => {
    const l = links.get(id);
    return [l?.fatherId, l?.motherId].filter((x): x is string => !!x);
  };
  if (wouldCreateCycleIn(keepId, dropId, parents) || wouldCreateCycleIn(dropId, keepId, parents)) {
    throw new ServiceError(400, "Tidak dapat menggabungkan orang yang berada dalam satu garis keturunan");
  }

  const conflict = findParentConflict(keep, drop);
  if (conflict) throw new ServiceError(409, conflict);

  await prisma.$transaction(async (tx) => {
    // Drop marriages that duplicate one the kept person already has with the same spouse.
    const keepSpouses = new Set(
      (await tx.marriage.findMany({ where: { OR: [{ husbandId: keepId }, { wifeId: keepId }] } })).map((m) =>
        m.husbandId === keepId ? m.wifeId : m.husbandId,
      ),
    );
    const dropMarriages = await tx.marriage.findMany({ where: { OR: [{ husbandId: dropId }, { wifeId: dropId }] } });
    const dupes = dropMarriages
      .filter((m) => keepSpouses.has(m.husbandId === dropId ? m.wifeId : m.husbandId))
      .map((m) => m.id);
    if (dupes.length) await tx.marriage.deleteMany({ where: { id: { in: dupes } } });
    await tx.person.updateMany({ where: { fatherId: dropId }, data: { fatherId: keepId } });
    await tx.person.updateMany({ where: { motherId: dropId }, data: { motherId: keepId } });
    // A marriage between the two people would become a self marriage.
    await tx.marriage.deleteMany({
      where: { OR: [{ husbandId: keepId, wifeId: dropId }, { husbandId: dropId, wifeId: keepId }] },
    });
    await tx.marriage.updateMany({ where: { husbandId: dropId }, data: { husbandId: keepId } });
    await tx.marriage.updateMany({ where: { wifeId: dropId }, data: { wifeId: keepId } });
    await tx.verification.updateMany({ where: { personId: dropId }, data: { personId: keepId } });
    if (drop.user) {
      // Detach before the drop row is deleted (User cascades from Person).
      await tx.user.update({ where: { id: drop.user.id }, data: { personId: keepId } });
    }
    await tx.person.update({
      where: { id: keepId },
      data: {
        fatherId: keep.fatherId ?? drop.fatherId,
        motherId: keep.motherId ?? drop.motherId,
        familyId: keep.familyId ?? drop.familyId,
        birthDate: keep.birthDate ?? drop.birthDate,
        deathDate: keep.deathDate ?? drop.deathDate,
        phone: keep.phone ?? drop.phone,
        notes: keep.notes ?? drop.notes,
        photo: keep.photo ?? drop.photo,
      },
    });
    await tx.person.delete({ where: { id: dropId } });
  });
  // The kept photo wins; the duplicate's file is removed unless it was adopted.
  if (drop.photo && keep.photo) await deletePhotoFile(uploadDir(), drop.photo);
  await audit(actor, "person.merge", "Person", keepId, { dropId, dropName: drop.fullName, keepName: keep.fullName });
  return { ok: true, keepId };
}
