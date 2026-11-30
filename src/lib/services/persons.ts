import type { Person, Prisma } from "@prisma/client";
import type { z } from "zod";
import { prisma } from "@/lib/db";
import { wouldCreateCycle } from "@/lib/cycle";
import { sendPasswordSetup } from "@/lib/password-setup";
import {
  canDeletePerson,
  canAssignFamily,
  canEditPerson,
  canLinkExisting,
  canDeleteMarriage,
  canSeeContact,
  canVerify,
  canViewPerson,
  type Kin,
  kinshipOf,
  statusAfterEdit,
  type Actor,
} from "@/lib/policy";
import type { createPersonSchema, createRootSchema, marriageSchema, relationSchema, updatePersonSchema } from "@/lib/schemas";
import { assertAddPath, spouseIdsOf } from "@/lib/paths";
import { classifyCandidates, hasBlockingCandidate, normalizeName, rankCandidates } from "@/lib/duplicates";
import { computeNasab } from "@/lib/nasab";
import { relatedSelect, visibleRelated } from "@/lib/visibility";
import { deletePhotoFile } from "@/lib/photo-store";
import { uploadDir } from "@/lib/photo";
import { ServiceError, audit, loadLinks } from "./common";

type PersonInput = z.output<typeof createPersonSchema>;
type RelationInput = z.output<typeof relationSchema>;
type RootInput = z.output<typeof createRootSchema>;

async function assertFamilyExists(familyId: string | null | undefined) {
  if (!familyId) return;
  const family = await prisma.family.findUnique({ where: { id: familyId }, select: { id: true } });
  if (!family) throw new ServiceError(400, "Keluarga tidak ditemukan");
}

/** Marks an existing record as changed by the actor: records the editor and re-queues verified data. */
export async function markEdited(tx: Prisma.TransactionClient, actor: Actor, person: Person, extra: Prisma.PersonUncheckedUpdateInput = {}, opts: { keepStatus?: boolean } = {}) {
  // keepStatus: the change only attaches a brand new (pending) record, so the record stays as
  // verified and visible. The new record itself still needs approval from someone else.
  const status = actor.role === "superadmin" || opts.keepStatus ? person.status : statusAfterEdit(person.status);
  const requeued = status !== person.status && status === "pending";
  const recordEdit = status === "pending";
  // Parent fields are only written when they still hold the value read earlier, so two
  // concurrent requests cannot overwrite each other's parent.
  const guard: Prisma.PersonWhereInput = {};
  if ("fatherId" in extra) guard.fatherId = person.fatherId;
  if ("motherId" in extra) guard.motherId = person.motherId;
  const res = await tx.person.updateMany({
    where: { id: person.id, ...guard },
    data: { ...extra, status, ...(opts.keepStatus ? {} : { updatedBy: actor.userId }), ...(requeued ? { verifiedBy: null, verifiedAt: null } : {}) },
  });
  if (res.count !== 1) throw new ServiceError(409, "Data baru saja berubah. Muat ulang halaman lalu coba lagi");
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
        family: { select: { name: true } },
        father: { select: relatedSelect },
        mother: { select: relatedSelect },
        fatherOf: { select: relatedSelect },
        motherOf: { select: relatedSelect },
        husbandIn: { select: { id: true, wife: { select: relatedSelect } } },
        wifeIn: { select: { id: true, husband: { select: relatedSelect } } },
        // only the existence of an account is exposed, never the email
        user: { select: { id: true } },
      },
    }),
    loadLinks(),
  ]);
  if (!row) return null;
  const kin = kinshipOf(actor.personId, id, links);
  if (!canViewPerson(actor, row, kin)) return null;
  const { father, mother, fatherOf, motherOf, husbandIn, wifeIn, user, ...own } = row;
  const see = (r: Parameters<typeof visibleRelated>[1]) => visibleRelated(actor, r, links);
  const spouses = [
    ...husbandIn.map((m) => ({ marriageId: m.id, person: see(m.wife) })),
    ...wifeIn.map((m) => ({ marriageId: m.id, person: see(m.husband) })),
  ].filter((s): s is { marriageId: string; person: NonNullable<typeof s.person> } => !!s.person);
  const children = (own.gender === "L" ? fatherOf : motherOf).map(see).filter((c): c is NonNullable<typeof c> => !!c);
  // The reason a record was rejected is shown only to people who may edit it.
  let rejection: { note: string | null; at: Date } | null = null;
  if (own.status === "rejected" && canEditPerson(actor, own, kin)) {
    const v = await prisma.verification.findFirst({
      where: { personId: id, action: "reject" },
      orderBy: { createdAt: "desc" },
      select: { note: true, createdAt: true },
    });
    if (v) rejection = { note: v.note, at: v.createdAt };
  }
  return {
    kin,
    hasAccount: !!user,
    rejection,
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
  // Ordinary members cannot create login accounts for others (it would let them verify their own data).
  if (input.email && actor.role === "member") throw new ServiceError(403, "Hanya admin yang boleh mengisi email orang lain");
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

/**
 * "Akar pohon baru": the only way to create a person without an anchor. Admins only;
 * members always add people through addRelation. Runs the same duplicate check.
 */
export async function createPerson(actor: Actor, input: RootInput) {
  if (actor.role === "member") throw new ServiceError(403, "Anggota menambah orang melalui relasi");
  if (actor.role === "family_admin" && !(input.familyId && actor.adminFamilyIds.includes(input.familyId))) {
    throw new ServiceError(403, "Anda bukan admin keluarga ini");
  }
  await assertFamilyExists(input.familyId);
  const { fatherName, confirmNew, ...personInput } = input;
  if (!confirmNew) await assertNoBlockingDuplicates(actor, personInput, fatherName);
  const { person, userId } = await prisma.$transaction((tx) => insertPerson(tx, actor, personInput));
  await mailSetup(userId);
  return person;
}

export interface DuplicateQuery {
  fullName: string;
  fatherName?: string | null;
  gender?: "L" | "P" | null;
  /** A person to leave out, used when renaming that person. */
  excludeId?: string;
}

/**
 * Same-name people the actor may view, ranked match > unknown > needs_father > different.
 * Names are compared in memory after normalization (diacritics, punctuation, case), so no
 * row cap or loose SQL prefilter can hide a real duplicate. Only the matching rows are loaded
 * in full. Hidden people are removed before classification, so they never leak or block.
 */
export async function findDuplicateCandidates(actor: Actor, q: DuplicateQuery) {
  const ids = await sameNameIds(q);
  if (!ids.length) return [];
  const [rows, links] = await Promise.all([
    prisma.person.findMany({ where: { id: { in: ids } }, include: { father: { select: relatedSelect } } }),
    loadLinks(),
  ]);
  const viewable = rows.filter((p) => p.id !== q.excludeId && canViewPerson(actor, p, kinshipOf(actor.personId, p.id, links)));
  const candidates = viewable.map((p) => {
    const canLink = canLinkExisting(actor, p, kinshipOf(actor.personId, p.id, links));
    const father = visibleRelated(actor, p.father, links);
    return {
      id: p.id,
      fullName: p.fullName,
      gender: p.gender,
      photo: p.photo,
      status: p.status,
      canLink,
      birthYear: p.birthDate ? p.birthDate.getUTCFullYear() : null,
      fatherName: father?.fullName ?? null,
      nasab: computeNasab({ gender: p.gender }, father),
    };
  });
  return rankCandidates(classifyCandidates({ fullName: q.fullName, fatherName: q.fatherName }, candidates)).slice(0, 10);
}

/** Ids of everyone whose normalized name equals the query (and gender, when given). */
export async function sameNameIds(q: DuplicateQuery): Promise<string[]> {
  const name = normalizeName(q.fullName);
  if (!name) return [];
  const names = await prisma.person.findMany({ select: { id: true, fullName: true, gender: true } });
  return names.filter((n) => normalizeName(n.fullName) === name && (!q.gender || n.gender === q.gender)).map((n) => n.id);
}

async function assertNoBlockingDuplicates(
  actor: Actor,
  input: { fullName: string; gender?: "L" | "P" },
  fatherName: string | null | undefined,
  excludeId?: string,
) {
  const candidates = await findDuplicateCandidates(actor, { fullName: input.fullName, fatherName, gender: input.gender, excludeId });
  if (hasBlockingCandidate(candidates)) {
    throw new ServiceError(
      409,
      `Sudah ada orang bernama ${input.fullName}. Pastikan dengan nama ayahnya.`,
      "DUPLICATE_CANDIDATES",
      { candidates },
    );
  }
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
  if (!input.confirmNew && normalizeName(input.fullName) !== normalizeName(person.fullName)) {
    // The person's own father (when the actor may see him) is the name to compare against.
    const own = person.fatherId ? await prisma.person.findUnique({ where: { id: person.fatherId } }) : null;
    const ownVisible = own && canViewPerson(actor, own, kinshipOf(actor.personId, own.id, await loadLinks()));
    await assertNoBlockingDuplicates(actor, { fullName: input.fullName, gender: input.gender }, ownVisible ? own.fullName : input.fatherName, id);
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
  if (actor.personId === id) throw new ServiceError(409, "Anda tidak bisa menghapus data diri sendiri");
  const children = await prisma.person.count({ where: { OR: [{ fatherId: id }, { motherId: id }] } });
  if (children > 0) {
    throw new ServiceError(409, "Orang ini masih punya anak. Gabungkan atau pindahkan anaknya dulu");
  }
  if (actor.role !== "superadmin") {
    const account = await prisma.user.findUnique({ where: { personId: id }, select: { id: true } });
    if (account) throw new ServiceError(403, "Orang ini punya akun login. Hanya superadmin yang boleh menghapusnya");
  }
  await prisma.person.delete({ where: { id } });
  await deletePhotoFile(uploadDir(), person.photo);
  await audit(actor, "person.delete", "Person", id, { fullName: person.fullName });
  return { ok: true };
}

/** Creates the Marriage row when a person has both parents and nothing joins them yet. */
async function ensureMarriage(tx: Prisma.TransactionClient, fatherId: string | null, motherId: string | null) {
  if (!fatherId || !motherId) return;
  await createMarriageIfAbsent(tx, fatherId, motherId);
}

/**
 * Creates a married row unless the couple already has one. There is no unique index (a couple may
 * legitimately have several rows, e.g. a remarriage), so a rare double submit can still insert a
 * duplicate row. The chart shows one link per couple, so that is harmless.
 */
async function createMarriageIfAbsent(tx: Prisma.TransactionClient, husbandId: string, wifeId: string, onlyActive = false) {
  // Children never revive an ended marriage (any row counts); an explicit marriage only
  // counts a row that is still "married", so a divorced couple can marry again.
  const found = await tx.marriage.findFirst({
    where: { husbandId, wifeId, ...(onlyActive ? { status: "married" } : {}) },
    select: { id: true },
  });
  if (!found) await tx.marriage.create({ data: { husbandId, wifeId, status: "married" } });
}

/** Loads a person the actor may view, or fails like a missing record (no leak of hidden people). */
async function getViewable(actor: Actor, id: string, links: Awaited<ReturnType<typeof loadLinks>>): Promise<Person> {
  const p = await prisma.person.findUnique({ where: { id } });
  if (!p || !canViewPerson(actor, p, kinshipOf(actor.personId, id, links))) {
    throw new ServiceError(404, "Orang tidak ditemukan");
  }
  return p;
}

type Links = Awaited<ReturnType<typeof loadLinks>>;

function assertLinkable(actor: Actor, target: Person, links: Links) {
  if (!canLinkExisting(actor, target, kinshipOf(actor.personId, target.id, links))) {
    throw new ServiceError(403, "Tidak boleh menautkan orang ini");
  }
}

/** Name of a person for the duplicate check, only when the actor may see that person. */
function visibleName(actor: Actor, p: Person | null, links: Links): string | null {
  return p && canViewPerson(actor, p, kinshipOf(actor.personId, p.id, links)) ? p.fullName : null;
}

/** Spouse ids of a person: marriage rows plus the other parent of any shared child. */
async function loadSpouseIds(personId: string): Promise<string[]> {
  const [marriages, children] = await Promise.all([
    prisma.marriage.findMany({
      where: { OR: [{ husbandId: personId }, { wifeId: personId }] },
      select: { husbandId: true, wifeId: true },
    }),
    prisma.person.findMany({ where: { OR: [{ fatherId: personId }, { motherId: personId }] }, select: { fatherId: true, motherId: true } }),
  ]);
  return spouseIdsOf(personId, marriages, children);
}

/** Checks that apply to every way of marrying two existing people (flow, rights, gender, ancestry). */
async function assertCanMarry(actor: Actor, anchor: Person, spouse: Person, spouseIds: string[], links: Links) {
  if (spouse.id === anchor.id) throw new ServiceError(400, "Tidak bisa menautkan orang ke dirinya sendiri");
  assertLinkable(actor, spouse, links);
  if (spouse.gender === anchor.gender) throw new ServiceError(400, "Pasangan harus berjenis kelamin berbeda");
  const [h, w] = anchor.gender === "L" ? [anchor.id, spouse.id] : [spouse.id, anchor.id];
  const rows = await prisma.marriage.findMany({ where: { husbandId: h, wifeId: w }, select: { status: true } });
  // An ended marriage does not block marrying again; co-parents without any row still count as spouses.
  if (rows.some((r) => r.status === "married") || (!rows.length && spouseIds.includes(spouse.id))) {
    throw new ServiceError(409, "Sudah menjadi pasangan");
  }
  if (kinshipOf(anchor.id, spouse.id, links) === "sibling") {
    throw new ServiceError(409, "Saudara kandung tidak boleh dijadikan pasangan");
  }
  // A person cannot marry their own ancestor or descendant.
  if ((await wouldCreateCycle(anchor.id, spouse.id)) || (await wouldCreateCycle(spouse.id, anchor.id))) {
    throw new ServiceError(409, "Pasangan tidak boleh leluhur atau keturunan sendiri");
  }
}

function isUniqueViolation(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";
}

async function createMarriage(data: Prisma.MarriageUncheckedCreateInput) {
  try {
    return await prisma.marriage.create({ data });
  } catch (e) {
    if (isUniqueViolation(e)) throw new ServiceError(409, "Sudah menjadi pasangan");
    throw e;
  }
}

/** Sets a parent field on an existing child after the cycle check; conflicts are 409. */
async function assertCanSetParent(child: Person, parent: Person) {
  const field = parent.gender === "L" ? "fatherId" : "motherId";
  if (child[field] && child[field] !== parent.id) {
    throw new ServiceError(409, parent.gender === "L" ? "Ayah sudah ada" : "Ibu sudah ada");
  }
  if (await wouldCreateCycle(child.id, parent.id)) {
    throw new ServiceError(409, "Relasi ini membuat silsilah berputar (siklus)");
  }
}

/**
 * Adds a relation to an existing anchor. Nothing is created without an origin and no
 * placeholder people are made: the flow rules live in paths.ts (shared with the chart UI).
 * With `existingPersonId` an existing person is linked instead of created.
 */
export async function addRelation(actor: Actor, anchorId: string, input: RelationInput) {
  const { type } = input;
  const anchor = await getPerson(anchorId);
  const links = await loadLinks();
  const kin = kinshipOf(actor.personId, anchorId, links);

  const spouseIds = await loadSpouseIds(anchorId);

  const existing = input.existingPersonId ? await getViewable(actor, input.existingPersonId, links) : null;
  // A spouse always has the opposite gender; a parent's gender picks father or mother.
  const newGender: "L" | "P" | undefined = existing
    ? existing.gender
    : type === "spouse"
      ? anchor.gender === "L" ? "P" : "L"
      : input.person?.gender;
  const check = assertAddPath(actor, anchor, kin, type, { spouseCount: spouseIds.length }, type === "parent" ? newGender : undefined);
  if (!check.ok) throw new ServiceError(check.status, check.message);
  if (existing && existing.id === anchorId) throw new ServiceError(400, "Tidak bisa menautkan orang ke dirinya sendiri");
  if (existing) assertLinkable(actor, existing, links);

  // Co-parent for a child: must already be a spouse of the anchor, of the opposite gender.
  let otherParent: Person | null = null;
  if (type === "child") {
    let otherId = input.otherParentId ?? null;
    if (!otherId) {
      if (spouseIds.length === 1) otherId = spouseIds[0];
      else if (anchor.gender === "L") throw new ServiceError(400, "Pilih ibu dari anak ini");
    }
    if (otherId) {
      if (!spouseIds.includes(otherId)) throw new ServiceError(400, "Orang tua lainnya harus pasangan dari orang ini");
      // Already a spouse of the anchor, so it may be someone the actor cannot view.
      otherParent = await getPerson(otherId);
      if (otherParent.gender === anchor.gender) throw new ServiceError(400, "Orang tua lainnya harus berjenis kelamin berbeda");
    }
  }

  let data: PersonInput | null = null;
  if (!existing) {
    const person = input.person as PersonInput;
    // Members cannot choose a family: relatives inherit the anchor's family.
    const familyId = actor.role === "member" ? anchor.familyId : (person.familyId ?? anchor.familyId);
    if (familyId !== anchor.familyId) {
      if (!canAssignFamily(actor, null, familyId)) throw new ServiceError(403, "Anda bukan admin keluarga ini");
      await assertFamilyExists(familyId);
    }
    data = { ...person, gender: newGender ?? person.gender, familyId };
    if (!input.confirmNew) {
      // The relation often fixes the new person's father: use that name instead of asking.
      let fatherName: string | null | undefined = input.fatherName;
      if (type === "child") {
        const father = anchor.gender === "L" ? anchor : otherParent;
        // A father the actor may not see is never used (no leak); the form then asks for the name.
        const known = visibleName(actor, father, links);
        if (known) fatherName = known;
      } else if (type === "sibling" && anchor.fatherId) {
        const known = visibleName(actor, await getPerson(anchor.fatherId), links);
        if (known) fatherName = known;
      }
      await assertNoBlockingDuplicates(actor, data, fatherName);
    }
  }

  const childFields = (): { fatherId: string | null; motherId: string | null } =>
    anchor.gender === "L"
      ? { fatherId: anchorId, motherId: otherParent?.id ?? null }
      : { motherId: anchorId, fatherId: otherParent?.id ?? null };

  if (existing) {
    // Pre-flight checks that need the database, before opening the transaction.
    if (type === "parent") await assertCanSetParent(anchor, existing);
    if (type === "child") {
      const f = childFields();
      if (f.fatherId) await assertCanSetParent(existing, f.fatherId === anchorId ? anchor : (otherParent as Person));
      if (f.motherId) await assertCanSetParent(existing, f.motherId === anchorId ? anchor : (otherParent as Person));
    }
    if (type === "sibling") {
      for (const pid of [anchor.fatherId, anchor.motherId]) {
        if (pid) await assertCanSetParent(existing, await getPerson(pid));
      }
    }
    if (type === "spouse") await assertCanMarry(actor, anchor, existing, spouseIds, links);
  }

  const result = await prisma.$transaction(async (tx) => {
    if (existing) {
      if (type === "parent") {
        const field = existing.gender === "L" ? "fatherId" : "motherId";
        await markEdited(tx, actor, anchor, { [field]: existing.id });
        const other = field === "fatherId" ? anchor.motherId : anchor.fatherId;
        await ensureMarriage(tx, field === "fatherId" ? existing.id : other, field === "fatherId" ? other : existing.id);
      } else if (type === "child") {
        const f = childFields();
        await markEdited(tx, actor, existing, { fatherId: f.fatherId ?? existing.fatherId, motherId: f.motherId ?? existing.motherId });
        await ensureMarriage(tx, f.fatherId ?? existing.fatherId, f.motherId ?? existing.motherId);
      } else if (type === "sibling") {
        const fatherId = existing.fatherId ?? anchor.fatherId;
        const motherId = existing.motherId ?? anchor.motherId;
        await markEdited(tx, actor, existing, { fatherId, motherId });
        await ensureMarriage(tx, fatherId, motherId);
      } else {
        const [husbandId, wifeId] = anchor.gender === "L" ? [anchorId, existing.id] : [existing.id, anchorId];
        // Marrying someone changes no field of that person, so their verified status stays.
        await createMarriageIfAbsent(tx, husbandId, wifeId, true);
      }
      return { person: existing, userId: null as string | null, linked: true };
    }
    const d = data as PersonInput;
    if (type === "parent") {
      const field = d.gender === "L" ? "fatherId" : "motherId";
      const created = await insertPerson(tx, actor, d);
      // a brand new person cannot be an ancestor of anything yet, so no cycle is possible here
      await markEdited(tx, actor, anchor, { [field]: created.person.id }, { keepStatus: kin !== "self" });
      const other = field === "fatherId" ? anchor.motherId : anchor.fatherId;
      await ensureMarriage(tx, field === "fatherId" ? created.person.id : other, field === "fatherId" ? other : created.person.id);
      return { ...created, linked: false };
    }
    if (type === "child") {
      const f = childFields();
      const created = await insertPerson(tx, actor, d, f);
      await ensureMarriage(tx, f.fatherId, f.motherId);
      return { ...created, linked: false };
    }
    if (type === "sibling") {
      const created = await insertPerson(tx, actor, d, { fatherId: anchor.fatherId, motherId: anchor.motherId });
      await ensureMarriage(tx, anchor.fatherId, anchor.motherId);
      return { ...created, linked: false };
    }
    // spouse: the person and the marriage are created together
    const created = await insertPerson(tx, actor, d);
    const [husbandId, wifeId] = anchor.gender === "L" ? [anchorId, created.person.id] : [created.person.id, anchorId];
    await createMarriageIfAbsent(tx, husbandId, wifeId, true);
    return { ...created, linked: false };
  });
  if (result.linked) {
    await audit(actor, "person.link", "Person", anchorId, { type, linkedId: result.person.id });
    return getPerson(result.person.id);
  }
  await mailSetup(result.userId);
  return result.person;
}

/** Link two existing persons as parent/child. Same rules as the chart: it goes through addRelation. */
export async function setParent(actor: Actor, childId: string, parentId: string) {
  return addRelation(actor, childId, { type: "parent", existingPersonId: parentId, fatherName: null });
}

/** Marries two existing persons with the same checks as the chart flow, plus dates and status. */
export async function addMarriage(actor: Actor, personId: string, input: z.output<typeof marriageSchema>) {
  const person = await getPerson(personId);
  const links = await loadLinks();
  const spouse = await getViewable(actor, input.spouseId, links);
  const spouseIds = await loadSpouseIds(personId);
  const check = assertAddPath(actor, person, kinshipOf(actor.personId, personId, links), "spouse", { spouseCount: spouseIds.length });
  if (!check.ok) throw new ServiceError(check.status, check.message);
  await assertCanMarry(actor, person, spouse, spouseIds, links);
  const [husband, wife] = person.gender === "L" ? [person, spouse] : [spouse, person];
  const marriage = await createMarriage({
    husbandId: husband.id,
    wifeId: wife.id,
    startDate: input.startDate,
    endDate: input.endDate,
    status: input.status,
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
  if (!canDeleteMarriage(actor, person, kin)) throw new ServiceError(403, "Tidak boleh menghapus pernikahan");
  await prisma.marriage.delete({ where: { id: marriageId } });
  await audit(actor, "marriage.delete", "Marriage", marriageId, {
    personId,
    husbandId: marriage.husbandId,
    wifeId: marriage.wifeId,
    status: marriage.status,
  });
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
