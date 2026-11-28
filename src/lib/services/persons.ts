import type { Person, Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "@/lib/db";
import { wouldCreateCycle } from "@/lib/cycle";
import { sendPasswordSetup } from "@/lib/password-setup";
import {
  canAddRelation,
  canDeletePerson,
  canAssignFamily,
  canEditPerson,
  canLinkExisting,
  canSeeContact,
  canVerify,
  canViewPerson,
  type Kin,
  kinshipOf,
  statusAfterEdit,
  type Actor,
  type RelationType,
} from "@/lib/policy";
import type { createPersonSchema, marriageSchema, updatePersonSchema } from "@/lib/schemas";
import { relatedSelect, visibleRelated } from "@/lib/visibility";
import { deletePhotoFile } from "@/lib/photo-store";
import { uploadDir } from "@/lib/photo";
import { ServiceError, audit, loadLinks } from "./common";

type PersonInput = z.output<typeof createPersonSchema>;

async function assertFamilyExists(familyId: string | null | undefined) {
  if (!familyId) return;
  const family = await prisma.family.findUnique({ where: { id: familyId }, select: { id: true } });
  if (!family) throw new ServiceError(400, "Keluarga tidak ditemukan");
}

/** Marks an existing record as changed by the actor: records the editor and re-queues verified data. */
export async function markEdited(tx: Prisma.TransactionClient, actor: Actor, person: Person, extra: Prisma.PersonUncheckedUpdateInput = {}) {
  const status = actor.role === "superadmin" ? person.status : statusAfterEdit(person.status);
  const requeued = status !== person.status && status === "pending";
  const recordEdit = status === "pending";
  await tx.person.update({
    where: { id: person.id },
    data: { ...extra, status, updatedBy: actor.userId, ...(requeued ? { verifiedBy: null, verifiedAt: null } : {}) },
  });
  // Every edit of a pending record is logged so no earlier editor can later approve it.
  if (recordEdit) await tx.verification.create({ data: { personId: person.id, actorId: actor.userId, action: "submit" } });
}

/** Everyone who ever submitted or edited each person (from the Verification history). */
async function submitters(personIds: string[]): Promise<Map<string, string[]>> {
  const rows = await prisma.verification.findMany({
    where: { personId: { in: personIds }, action: "submit", actorId: { not: null } },
    select: { personId: true, actorId: true },
  });
  const out = new Map<string, string[]>();
  for (const r of rows) out.set(r.personId, [...(out.get(r.personId) ?? []), r.actorId as string]);
  return out;
}

/** Redacts contact fields the actor may not see. */
export function redactPerson<T extends Person>(actor: Actor, person: T, kin: Kin): T {
  if (canSeeContact(actor, person, kin)) return person;
  return { ...person, phone: null, notes: null };
}

/** Persons visible to the actor, with contact fields redacted where needed. */
export async function listVisiblePersons(actor: Actor) {
  const [rows, links] = await Promise.all([
    prisma.person.findMany({ orderBy: { fullName: "asc" }, include: { father: { select: relatedSelect } } }),
    loadLinks(),
  ]);
  return rows
    .map((p) => ({ p, kin: kinshipOf(actor.personId, p.id, links) }))
    .filter(({ p, kin }) => canViewPerson(actor, p, kin))
    .map(({ p, kin }) => ({ ...redactPerson(actor, p, kin), father: visibleRelated(actor, p.father, links) }));
}

/**
 * One person with relations reduced to id, name and gender, and only the relations
 * the actor may view. Returns null when the person does not exist or is not visible.
 */
export async function getPersonDetail(actor: Actor, id: string) {
  const [row, links] = await Promise.all([
    prisma.person.findUnique({
      where: { id },
      include: {
        father: { select: relatedSelect },
        mother: { select: relatedSelect },
        fatherOf: { select: relatedSelect },
        motherOf: { select: relatedSelect },
        husbandIn: { select: { id: true, wife: { select: relatedSelect } } },
        wifeIn: { select: { id: true, husband: { select: relatedSelect } } },
      },
    }),
    loadLinks(),
  ]);
  if (!row) return null;
  const kin = kinshipOf(actor.personId, id, links);
  if (!canViewPerson(actor, row, kin)) return null;
  const { father, mother, fatherOf, motherOf, husbandIn, wifeIn, ...own } = row;
  const see = (r: Parameters<typeof visibleRelated>[1]) => visibleRelated(actor, r, links);
  const spouses = [
    ...husbandIn.map((m) => ({ marriageId: m.id, person: see(m.wife) })),
    ...wifeIn.map((m) => ({ marriageId: m.id, person: see(m.husband) })),
  ].filter((s): s is { marriageId: string; person: NonNullable<typeof s.person> } => !!s.person);
  const children = (own.gender === "L" ? fatherOf : motherOf).map(see).filter((c): c is NonNullable<typeof c> => !!c);
  return {
    kin,
    person: redactPerson(actor, own, kin),
    father: see(father),
    mother: see(mother),
    children,
    spouses,
  };
}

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
  await assertFamilyExists(input.familyId);
  const { person, userId } = await prisma.$transaction((tx) => insertPerson(tx, actor, input));
  await mailSetup(userId);
  return person;
}

export async function updatePerson(actor: Actor, id: string, input: z.output<typeof updatePersonSchema>) {
  const person = await getPerson(id);
  const kin = kinshipOf(actor.personId, id, await loadLinks());
  if (!canEditPerson(actor, person, kin)) throw new ServiceError(403, "Tidak boleh mengubah data ini");
  let familyChange: { familyId: string | null } | undefined;
  if (input.familyId !== undefined && input.familyId !== person.familyId) {
    if (!canAssignFamily(actor, person.familyId, input.familyId)) {
      throw new ServiceError(403, "Tidak boleh mengubah keluarga");
    }
    await assertFamilyExists(input.familyId);
    familyChange = { familyId: input.familyId };
  }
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
      updatedBy: actor.userId,
      ...familyChange,
      ...(status !== person.status && status === "pending" ? { verifiedBy: null, verifiedAt: null } : {}),
    },
  });
  if (status === "pending") {
    await prisma.verification.create({ data: { personId: id, actorId: actor.userId, action: "submit" } });
  }
  await audit(actor, "person.update", "Person", id, { before: person, after: updated });
  return updated;
}

/**
 * Sends (or resends) the password setup mail. Admins with full access over the person only.
 * Attaches `email` to a person without a login first. Mail failures are reported to the caller.
 */
export async function resendPasswordSetup(actor: Actor, personId: string, email: string | null | undefined) {
  const person = await getPerson(personId);
  if (!(actor.role === "superadmin" || (actor.role === "family_admin" && actor.adminFamilyIds.includes(person.familyId ?? "")))) {
    throw new ServiceError(403, "Hanya admin yang boleh mengirim tautan atur kata sandi");
  }
  let user = await prisma.user.findUnique({ where: { personId } });
  if (!user) {
    if (!email) throw new ServiceError(400, "Email wajib diisi untuk orang yang belum punya akun");
    if (await prisma.user.findUnique({ where: { email } })) throw new ServiceError(409, "Email sudah terdaftar");
    user = await prisma.user.create({ data: { personId, email, role: "member" } });
  }
  try {
    await sendPasswordSetup(user.id);
  } catch (e) {
    console.error("Gagal mengirim email atur kata sandi", e);
    throw new ServiceError(502, "Gagal mengirim email, coba lagi nanti");
  }
  await audit(actor, "person.resendSetup", "Person", personId, { userId: user.id });
  return { ok: true };
}

export async function deletePerson(actor: Actor, id: string) {
  const person = await getPerson(id);
  if (!canDeletePerson(actor, person)) throw new ServiceError(403, "Tidak boleh menghapus data ini");
  await prisma.person.delete({ where: { id } });
  await deletePhotoFile(uploadDir(), person.photo);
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
  // Members cannot choose a family: relatives inherit the anchor's family.
  const familyId = actor.role === "member" ? anchor.familyId : (input.familyId ?? anchor.familyId);
  if (familyId !== anchor.familyId) {
    if (!canAssignFamily(actor, null, familyId)) throw new ServiceError(403, "Anda bukan admin keluarga ini");
    await assertFamilyExists(familyId);
  }
  const data: PersonInput = { ...input, familyId };

  const result = await prisma.$transaction(async (tx) => {
    if (type === "parent") {
      const field = data.gender === "L" ? "fatherId" : "motherId";
      if (anchor[field]) {
        throw new ServiceError(409, data.gender === "L" ? "Ayah sudah ada" : "Ibu sudah ada");
      }
      const created = await insertPerson(tx, actor, data);
      // a brand new person cannot be an ancestor of anything yet, so no cycle is possible here
      await markEdited(tx, actor, anchor, { [field]: created.person.id });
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
      await markEdited(tx, actor, anchor, { fatherId, motherId });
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
  // Linking to an existing person must not hand the actor rights over someone else's record.
  if (!canLinkExisting(actor, parent)) throw new ServiceError(403, "Tidak boleh menautkan orang ini sebagai orang tua");
  if (await wouldCreateCycle(childId, parentId)) {
    throw new ServiceError(409, "Relasi ini membuat silsilah berputar (siklus)");
  }
  const field = parent.gender === "L" ? "fatherId" : "motherId";
  if (child[field]) throw new ServiceError(409, parent.gender === "L" ? "Ayah sudah ada" : "Ibu sudah ada");
  await prisma.$transaction((tx) => markEdited(tx, actor, child, { [field]: parentId }));
  await audit(actor, "person.setParent", "Person", childId, { parentId });
  return getPerson(childId);
}

export async function addMarriage(actor: Actor, personId: string, input: z.output<typeof marriageSchema>) {
  const person = await getPerson(personId);
  const kin = kinshipOf(actor.personId, personId, await loadLinks());
  if (!canAddRelation(actor, person, kin, "spouse")) throw new ServiceError(403, "Tidak boleh menambah pernikahan");
  const spouse = await getPerson(input.spouseId);
  if (!canLinkExisting(actor, spouse)) throw new ServiceError(403, "Tidak boleh menautkan orang ini sebagai pasangan");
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
  const editors = (await submitters([id])).get(id);
  if (!canVerify(actor, { ...person, editors }, kin)) throw new ServiceError(403, "Tidak boleh memverifikasi data ini");
  const approved = action === "approve";
  // Conditional update so two concurrent decisions cannot both succeed.
  const res = await prisma.person.updateMany({
    where: { id, status: "pending" },
    data: {
      status: approved ? "verified" : "rejected",
      verifiedBy: approved ? actor.userId : null,
      verifiedAt: approved ? new Date() : null,
    },
  });
  if (res.count !== 1) throw new ServiceError(409, "Data tidak sedang menunggu verifikasi");
  const updated = await getPerson(id);
  await prisma.verification.create({ data: { personId: id, actorId: actor.userId, action, note } });
  await audit(actor, `person.${action}`, "Person", id, { note });
  return updated;
}

/** Pending persons the actor is allowed to verify. */
export async function verificationQueue(actor: Actor) {
  const [pending, links] = await Promise.all([
    prisma.person.findMany({ where: { status: "pending" }, orderBy: { updatedAt: "asc" }, include: { father: { select: relatedSelect } } }),
    loadLinks(),
  ]);
  const editors = await submitters(pending.map((p) => p.id));
  return pending
    .filter((p) => canVerify(actor, { ...p, editors: editors.get(p.id) }, kinshipOf(actor.personId, p.id, links)))
    .map((p) => ({
      ...redactPerson(actor, p, kinshipOf(actor.personId, p.id, links)),
      father: visibleRelated(actor, p.father, links),
    }));
}
