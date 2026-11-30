// Pure visibility helpers for related records and graph nodes. No Prisma access here.
import { canViewPerson, kinshipOf, type Actor, type PersonLink, type PersonStatus } from "./policy";

export interface VisibilityFields {
  id: string;
  familyId: string | null;
  createdBy: string | null;
  updatedBy?: string | null;
  status: PersonStatus;
  photo?: string | null;
}

export interface RelatedPerson {
  id: string;
  fullName: string;
  gender: "L" | "P";
  /** The photo file name, so avatars know whether to request /api/persons/<id>/photo. */
  photo?: string | null;
}

/** Prisma select that carries everything `visibleRelated` needs and nothing sensitive. */
export const relatedSelect = {
  id: true,
  fullName: true,
  gender: true,
  familyId: true,
  createdBy: true,
  updatedBy: true,
  status: true,
  photo: true,
} as const;

/**
 * Reduces a related person (father, mother, child, spouse) to id, name and gender,
 * or null when the actor may not view that record.
 */
export function visibleRelated(
  actor: Actor,
  rel: (VisibilityFields & RelatedPerson) | null | undefined,
  links: Map<string, PersonLink>,
): RelatedPerson | null {
  if (!rel) return null;
  if (!canViewPerson(actor, rel, kinshipOf(actor.personId, rel.id, links))) return null;
  return { id: rel.id, fullName: rel.fullName, gender: rel.gender, photo: rel.photo ?? null };
}

export const HIDDEN_NAME = "";

/**
 * Anonymizes chart people the actor may not view (unverified records of unrelated people).
 * The node stays so the structure of the tree is intact, but the name is removed.
 */
export function maskGraphPeople<T extends VisibilityFields & { fullName: string }>(
  actor: Actor,
  people: T[],
  links: Map<string, PersonLink>,
): T[] {
  return people.map((p) =>
    canViewPerson(actor, p, kinshipOf(actor.personId, p.id, links))
      ? p
      : { ...p, fullName: HIDDEN_NAME, photo: null, ...("birthYear" in p ? { birthYear: null, deathYear: null } : {}) },
  );
}
