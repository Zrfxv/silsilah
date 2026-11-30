// Pure authorization and verification policy. No Prisma access here.

export type Role = "superadmin" | "family_admin" | "member";
export type PersonStatus = "draft" | "pending" | "verified" | "rejected";
export type Kin = "self" | "parent" | "grandparent" | "ancestor" | "sibling" | "child" | "other";
export type RelationType = "parent" | "sibling" | "child" | "spouse";

export interface Actor {
  userId: string;
  personId: string;
  role: Role;
  adminFamilyIds: string[];
}

export interface PersonLink {
  id: string;
  fatherId: string | null;
  motherId: string | null;
}

function parentsOf(p: PersonLink | undefined): string[] {
  if (!p) return [];
  return [p.fatherId, p.motherId].filter((x): x is string => !!x);
}

/** Kinship of `targetId` relative to the actor's person. */
export function kinshipOf(actorPersonId: string, targetId: string, people: Map<string, PersonLink>): Kin {
  if (actorPersonId === targetId) return "self";
  const actor = people.get(actorPersonId);
  const target = people.get(targetId);
  if (!actor || !target) return "other";
  const actorParents = parentsOf(actor);
  if (actorParents.includes(targetId)) return "parent";
  if (parentsOf(target).includes(actorPersonId)) return "child";
  const targetParents = parentsOf(target);
  if (targetParents.some((id) => actorParents.includes(id))) return "sibling";
  for (const pid of actorParents) {
    if (parentsOf(people.get(pid)).includes(targetId)) return "grandparent";
  }
  // Great-grandparents and further up: walk the parent chain (bounded, cycle-safe).
  const seen = new Set<string>([actorPersonId]);
  let level = actorParents.flatMap((pid) => parentsOf(people.get(pid)));
  for (let depth = 3; level.length && depth < 200; depth++) {
    const next: string[] = [];
    for (const id of level) {
      if (seen.has(id)) continue;
      seen.add(id);
      if (id === targetId) return "ancestor";
      next.push(...parentsOf(people.get(id)));
    }
    level = next;
  }
  return "other";
}

export function isFamilyAdminOf(actor: Actor, familyId: string | null | undefined): boolean {
  return actor.role === "family_admin" && !!familyId && actor.adminFamilyIds.includes(familyId);
}

function hasFullAccess(actor: Actor, familyId: string | null | undefined): boolean {
  return actor.role === "superadmin" || isFamilyAdminOf(actor, familyId);
}

/**
 * Whether the actor may add a relation of `relation` to an anchor person (role limits only;
 * the add-flow rules live in paths.ts).
 * Members: self -> parent, sibling, child, spouse. Parents, grandparents and further ancestors
 * -> parent, child, spouse (a child of a grandparent is an uncle or aunt). Nothing else.
 */
export function canAddRelation(
  actor: Actor,
  anchor: { familyId: string | null },
  anchorKin: Kin,
  relation: RelationType,
): boolean {
  if (hasFullAccess(actor, anchor.familyId)) return true;
  if (actor.role !== "member") return false;
  if (anchorKin === "self") return true;
  if (anchorKin === "parent" || anchorKin === "grandparent" || anchorKin === "ancestor") {
    return relation === "parent" || relation === "child" || relation === "spouse";
  }
  return false;
}

/**
 * Deleting a marriage removes a link from every chart, so members may only do it for their own
 * marriages or their parents' (the anchor person is the actor or a parent). Grandparents and
 * further ancestors need an admin or the creator of the anchor record.
 */
export function canDeleteMarriage(
  actor: Actor,
  anchor: { familyId: string | null; createdBy: string | null },
  anchorKin: Kin,
): boolean {
  if (hasFullAccess(actor, anchor.familyId)) return true;
  if (actor.role !== "member") return false;
  return anchor.createdBy === actor.userId || anchorKin === "self" || anchorKin === "parent";
}

export function canEditPerson(
  actor: Actor,
  person: { familyId: string | null; createdBy: string | null },
  kin: Kin,
): boolean {
  if (hasFullAccess(actor, person.familyId)) return true;
  if (person.createdBy === actor.userId) return true;
  return kin === "self" || kin === "parent" || kin === "child" || kin === "sibling";
}

export function canDeletePerson(
  actor: Actor,
  person: { familyId: string | null; createdBy: string | null; status: PersonStatus },
): boolean {
  if (hasFullAccess(actor, person.familyId)) return true;
  return person.createdBy === actor.userId && person.status !== "verified";
}

export function canVerify(
  actor: Actor,
  person: { familyId: string | null; createdBy: string | null; updatedBy?: string | null; editors?: string[] },
  kin: Kin,
): boolean {
  if (actor.role === "superadmin") return true;
  // Neither the author, the latest editor nor anyone who submitted a change can approve it.
  if (person.createdBy === actor.userId || person.updatedBy === actor.userId) return false;
  if (person.editors?.includes(actor.userId)) return false;
  // Nobody below superadmin approves their own Person record.
  if (kin === "self") return false;
  if (isFamilyAdminOf(actor, person.familyId)) return true;
  return kin === "parent" || kin === "child" || kin === "sibling";
}

/**
 * Whether the actor may attach an existing person (as parent, child, sibling or spouse) to an anchor.
 * Linking rewrites the target's parent fields and records the actor as its editor, so it is
 * limited to targets the actor already has rights over: admins with full access, the creator,
 * or the actor's own record, parents, children and siblings (the kinds canEditPerson allows).
 * Other verified people can never be taken over by linking them.
 */
export function canLinkExisting(
  actor: Actor,
  target: { familyId: string | null; createdBy: string | null },
  targetKin: Kin,
): boolean {
  if (hasFullAccess(actor, target.familyId) || target.createdBy === actor.userId) return true;
  return targetKin === "self" || targetKin === "parent" || targetKin === "child" || targetKin === "sibling";
}

/** Unverified records are visible only to people who can edit or verify them. */
export function canViewPerson(
  actor: Actor,
  person: { familyId: string | null; createdBy: string | null; updatedBy?: string | null; status: PersonStatus },
  kin: Kin,
): boolean {
  return person.status === "verified" || canEditPerson(actor, person, kin) || canVerify(actor, person, kin);
}

/** Phone and notes are limited to people who may edit the record. */
export function canSeeContact(
  actor: Actor,
  person: { familyId: string | null; createdBy: string | null },
  kin: Kin,
): boolean {
  return canEditPerson(actor, person, kin);
}

/** Only admins may move a person between families (superadmin, or admin of both old and new family). */
export function canAssignFamily(
  actor: Actor,
  currentFamilyId: string | null,
  newFamilyId: string | null,
): boolean {
  if (actor.role === "superadmin") return true;
  if (actor.role !== "family_admin" || !newFamilyId) return false;
  return actor.adminFamilyIds.includes(newFamilyId) && (!currentFamilyId || actor.adminFamilyIds.includes(currentFamilyId));
}

/** A verified (or rejected) record that is edited goes back to the pending queue. */
export function statusAfterEdit(status: PersonStatus): PersonStatus {
  if (status === "verified" || status === "rejected") return "pending";
  return status;
}
