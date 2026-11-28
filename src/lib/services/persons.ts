import type { Person, Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "@/lib/db";
import { wouldCreateCycle } from "@/lib/cycle";
import { sendPasswordSetup } from "@/lib/password-setup";
import {
  canAddRelation,
  canDeletePerson,
  canEditPerson,
  canVerify,
  kinshipOf,
  statusAfterEdit,
  type Actor,
  type RelationType,
} from "@/lib/policy";
import type { createPersonSchema, marriageSchema, updatePersonSchema } from "@/lib/schemas";
import { ServiceError, audit, loadLinks } from "./common";

type PersonInput = z.output<typeof createPersonSchema>;

async function getPerson(id: string): Promise<Person> {
  const p = await prisma.person.findUnique({ where: { id } });
  if (!p) throw new ServiceError(404, "Orang tidak ditemukan");
  return p;
}

function initialStatus(actor: Actor) {
  return actor.role === "superadmin" ? ("verified" as const) : ("pending" as const);
}

function newPersonData(actor: Actor, input: PersonInput, extra: Partial<Prisma.PersonUncheckedCreateInput>) {
  const status = initialStatus(actor);
  return {
    fullName: input.fullName,
    gender: input.gender,
    birthDate: input.birthDate,
    deathDate: input.deathDate,
    phone: input.phone,
    notes: input.notes,
    familyId: input.familyId ?? null,
    status,
    createdBy: actor.userId,
    verifiedBy: status === "verified" ? actor.userId : null,
    verifiedAt: status === "verified" ? new Date() : null,
    ...extra,
  } satisfies Prisma.PersonUncheckedCreateInput;
}

/** Creates a person (and a login User if email given). Sends the password setup mail afterwards. */
async function insertPerson(
  tx: Prisma.TransactionClient,
  actor: Actor,
  input: PersonInput,
  extra: Partial<Prisma.PersonUncheckedCreateInput> = {},
) {
  const person = await tx.person.create({ data: newPersonData(actor, input, extra) });
  let userId: string | null = null;
  if (input.email) {
    const existing = await tx.user.findUnique({ where: { email: input.email } });
    if (existing) throw new ServiceError(409, "Email sudah terdaftar");
    const user = await tx.user.create({ data: { personId: person.id, email: input.email, role: "member" } });
    userId = user.id;
  }
  await tx.verification.create({
    data: { personId: person.id, actorId: actor.userId, action: "submit" },
  });
  await tx.auditLog.create({
    data: {
      userId: actor.userId,
      action: "person.create",
      entityType: "Person",
      entityId: person.id,
      data: { fullName: person.fullName, relation: extra.fatherId || extra.motherId ? "linked" : "root" },
    },
  });
  return { person, userId };
}

async function mailSetup(userId: string | null) {
  if (!userId) return;
  try {
    await sendPasswordSetup(userId);
  } catch (e) {
    console.error("Gagal mengirim email atur kata sandi", e);
  }
}

export async function createPerson(actor: Actor, input: PersonInput) {
  if (actor.role === "member") throw new ServiceError(403, "Anggota menambah orang melalui relasi");
  if (actor.role === "family_admin" && !(input.familyId && actor.adminFamilyIds.includes(input.familyId))) {
    throw new ServiceError(403, "Anda bukan admin keluarga ini");
  }
  const { person, userId } = await prisma.$transaction((tx) => insertPerson(tx, actor, input));
  await mailSetup(userId);
  return person;
}

export async function updatePerson(actor: Actor, id: string, input: z.output<typeof updatePersonSchema>) {
  const person = await getPerson(id);
  const kin = kinshipOf(actor.personId, id, await loadLinks());
  if (!canEditPerson(actor, person, kin)) throw new ServiceError(403, "Tidak boleh mengubah data ini");
  const status = actor.role === "superadmin" ? person.status : statusAfterEdit(person.status);
  const updated = await prisma.person.update({
    where: { id },
    data: {
      fullName: input.fullName,
      gender: input.gender,
      birthDate: input.birthDate,
      deathDate: input.deathDate,
      phone: input.phone,
      notes: input.notes,
      status,
      ...(status !== person.status && status === "pending" ? { verifiedBy: null, verifiedAt: null } : {}),
    },
  });
  if (status === "pending" && person.status !== "pending") {
    await prisma.verification.create({ data: { personId: id, actorId: actor.userId, action: "submit" } });
  }
  await audit(actor, "person.update", "Person", id, { before: person, after: updated });
  return updated;
}

export async function deletePerson(actor: Actor, id: string) {
  const person = await getPerson(id);
  if (!canDeletePerson(actor, person)) throw new ServiceError(403, "Tidak boleh menghapus data ini");
  await prisma.person.delete({ where: { id } });
  await audit(actor, "person.delete", "Person", id, { fullName: person.fullName });
  return { ok: true };
}

export async function addRelation(
  actor: Actor,
  anchorId: string,
  type: Exclude<RelationType, "spouse">,
  input: PersonInput,
) {
  const anchor = await getPerson(anchorId);
  const links = await loadLinks();
  const kin = kinshipOf(actor.personId, anchorId, links);
  if (!canAddRelation(actor, anchor, kin, type)) throw new ServiceError(403, "Tidak boleh menambah relasi ini");
  const data: PersonInput = { ...input, familyId: input.familyId ?? anchor.familyId };

  const result = await prisma.$transaction(async (tx) => {
    if (type === "parent") {
      const field = data.gender === "L" ? "fatherId" : "motherId";
      if (anchor[field]) {
        throw new ServiceError(409, data.gender === "L" ? "Ayah sudah ada" : "Ibu sudah ada");
      }
      const created = await insertPerson(tx, actor, data);
      // a brand new person cannot be an ancestor of anything yet, so no cycle is possible here
      await tx.person.update({ where: { id: anchorId }, data: { [field]: created.person.id } });
      return created;
    }
    if (type === "child") {
      const parentField = anchor.gender === "L" ? "fatherId" : "motherId";
      return insertPerson(tx, actor, data, { [parentField]: anchorId });
    }
    // sibling: make sure parents exist, creating placeholders so the sibling can be linked
    let fatherId = anchor.fatherId;
    let motherId = anchor.motherId;
    const placeholder = (gender: "L" | "P"): PersonInput => ({
      fullName: `${gender === "L" ? "Ayah" : "Ibu"} dari ${anchor.fullName}`,
      gender,
      birthDate: null,
      deathDate: null,
      phone: null,
      notes: "Dibuat otomatis saat menambah saudara",
      familyId: data.familyId,
      email: null,
    });
    if (!fatherId) {
      fatherId = (await insertPerson(tx, actor, placeholder("L"))).person.id;
    }
    if (!motherId) {
      motherId = (await insertPerson(tx, actor, placeholder("P"))).person.id;
    }
    if (fatherId !== anchor.fatherId || motherId !== anchor.motherId) {
      await tx.person.update({ where: { id: anchorId }, data: { fatherId, motherId } });
    }
    return insertPerson(tx, actor, data, { fatherId, motherId });
  });
  await mailSetup(result.userId);
  return result.person;
}

/** Link two existing persons as parent/child, rejecting ancestry cycles. */
export async function setParent(actor: Actor, childId: string, parentId: string) {
  const [child, parent] = await Promise.all([getPerson(childId), getPerson(parentId)]);
  const kin = kinshipOf(actor.personId, childId, await loadLinks());
  if (!canAddRelation(actor, child, kin, "parent")) throw new ServiceError(403, "Tidak boleh menambah relasi ini");
  if (await wouldCreateCycle(childId, parentId)) {
    throw new ServiceError(409, "Relasi ini membuat silsilah berputar (siklus)");
  }
  const field = parent.gender === "L" ? "fatherId" : "motherId";
  if (child[field]) throw new ServiceError(409, parent.gender === "L" ? "Ayah sudah ada" : "Ibu sudah ada");
  const updated = await prisma.person.update({
    where: { id: childId },
    data: { [field]: parentId, status: statusAfterEdit(child.status) },
  });
  await audit(actor, "person.setParent", "Person", childId, { parentId });
  return updated;
}

export async function addMarriage(actor: Actor, personId: string, input: z.output<typeof marriageSchema>) {
  const person = await getPerson(personId);
  const kin = kinshipOf(actor.personId, personId, await loadLinks());
  if (!canAddRelation(actor, person, kin, "spouse")) throw new ServiceError(403, "Tidak boleh menambah pernikahan");
  const spouse = await getPerson(input.spouseId);
  if (spouse.gender === person.gender) throw new ServiceError(400, "Pasangan harus berjenis kelamin berbeda");
  const [husband, wife] = person.gender === "L" ? [person, spouse] : [spouse, person];
  const marriage = await prisma.marriage.create({
    data: {
      husbandId: husband.id,
      wifeId: wife.id,
      startDate: input.startDate,
      endDate: input.endDate,
      status: input.status,
    },
  });
  await audit(actor, "marriage.create", "Marriage", marriage.id, { husbandId: husband.id, wifeId: wife.id });
  return marriage;
}

export async function deleteMarriage(actor: Actor, personId: string, marriageId: string) {
  const marriage = await prisma.marriage.findUnique({ where: { id: marriageId } });
  if (!marriage || (marriage.husbandId !== personId && marriage.wifeId !== personId)) {
    throw new ServiceError(404, "Pernikahan tidak ditemukan");
  }
  const person = await getPerson(personId);
  const kin = kinshipOf(actor.personId, personId, await loadLinks());
  if (!canAddRelation(actor, person, kin, "spouse")) throw new ServiceError(403, "Tidak boleh menghapus pernikahan");
  await prisma.marriage.delete({ where: { id: marriageId } });
  await audit(actor, "marriage.delete", "Marriage", marriageId);
  return { ok: true };
}

export async function verifyPerson(
  actor: Actor,
  id: string,
  action: "approve" | "reject",
  note: string | null,
) {
  const person = await getPerson(id);
  if (person.status !== "pending") throw new ServiceError(409, "Data tidak sedang menunggu verifikasi");
  const kin = kinshipOf(actor.personId, id, await loadLinks());
  if (!canVerify(actor, person, kin)) throw new ServiceError(403, "Tidak boleh memverifikasi data ini");
  const approved = action === "approve";
  const updated = await prisma.person.update({
    where: { id },
    data: {
      status: approved ? "verified" : "rejected",
      verifiedBy: approved ? actor.userId : null,
      verifiedAt: approved ? new Date() : null,
    },
  });
  await prisma.verification.create({ data: { personId: id, actorId: actor.userId, action, note } });
  await audit(actor, `person.${action}`, "Person", id, { note });
  return updated;
}

/** Pending persons the actor is allowed to verify. */
export async function verificationQueue(actor: Actor) {
  const [pending, links] = await Promise.all([
    prisma.person.findMany({ where: { status: "pending" }, orderBy: { updatedAt: "asc" }, include: { father: true } }),
    loadLinks(),
  ]);
  return pending.filter((p) => canVerify(actor, p, kinshipOf(actor.personId, p.id, links)));
}
