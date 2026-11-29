// Pure add-flow ("alur") rules shared by the server (addRelation) and the chart UI.
// A person is never created out of nowhere: every addition hangs on an existing anchor.
import { canAddRelation, type Actor, type Kin, type RelationType } from "./policy";

export interface PathAnchor {
  familyId: string | null;
  fatherId: string | null;
  motherId: string | null;
  gender: "L" | "P";
}

export interface PathContext {
  /** Number of spouses of the anchor (marriages plus co-parents of existing children). */
  spouseCount: number;
}

export interface Availability {
  allowed: boolean;
  reason?: string;
}

export interface Additions {
  fatherAdd: Availability;
  motherAdd: Availability;
  spouse: Availability;
  child: Availability;
  sibling: Availability;
}

export type PathCheck = { ok: true } | { ok: false; status: number; message: string };

export const REASON_NO_RIGHT = "Anda tidak berhak menambah relasi ini";
export const REASON_NEED_PARENT = "Tambahkan ayah atau ibu terlebih dahulu";
export const REASON_NEED_WIFE = "Tambahkan istri terlebih dahulu";
export const REASON_FATHER_EXISTS = "Ayah sudah ada";
export const REASON_MOTHER_EXISTS = "Ibu sudah ada";

/**
 * Checks one addition. `parentGender` is the gender of the new parent when relation is "parent".
 * Status 403 means a role limit, 409 means the flow order is not respected.
 */
export function assertAddPath(
  actor: Actor,
  anchor: PathAnchor,
  kin: Kin,
  relation: RelationType,
  ctx: PathContext,
  parentGender?: "L" | "P",
): PathCheck {
  if (!canAddRelation(actor, anchor, kin, relation)) return { ok: false, status: 403, message: REASON_NO_RIGHT };
  if (relation === "parent") {
    if (parentGender === "L" && anchor.fatherId) return { ok: false, status: 409, message: REASON_FATHER_EXISTS };
    if (parentGender === "P" && anchor.motherId) return { ok: false, status: 409, message: REASON_MOTHER_EXISTS };
  }
  if (relation === "sibling" && !anchor.fatherId && !anchor.motherId) {
    return { ok: false, status: 409, message: REASON_NEED_PARENT };
  }
  if (relation === "child" && anchor.gender === "L" && ctx.spouseCount < 1) {
    return { ok: false, status: 409, message: REASON_NEED_WIFE };
  }
  return { ok: true };
}

function toAvailability(c: PathCheck): Availability {
  return c.ok ? { allowed: true } : { allowed: false, reason: c.message };
}

/** Everything the chart may offer for one anchor, with a reason for each disabled action. */
export function availableAdditions(actor: Actor, anchor: PathAnchor, kin: Kin, ctx: PathContext): Additions {
  return {
    fatherAdd: toAvailability(assertAddPath(actor, anchor, kin, "parent", ctx, "L")),
    motherAdd: toAvailability(assertAddPath(actor, anchor, kin, "parent", ctx, "P")),
    spouse: toAvailability(assertAddPath(actor, anchor, kin, "spouse", ctx)),
    child: toAvailability(assertAddPath(actor, anchor, kin, "child", ctx)),
    sibling: toAvailability(assertAddPath(actor, anchor, kin, "sibling", ctx)),
  };
}

/** Spouse ids of a person: marriage rows plus the other parent of any shared child. */
export function spouseIdsOf(
  personId: string,
  marriages: { husbandId: string; wifeId: string }[],
  children: { fatherId: string | null; motherId: string | null }[],
): string[] {
  const out = new Set<string>();
  for (const m of marriages) {
    if (m.husbandId === personId) out.add(m.wifeId);
    else if (m.wifeId === personId) out.add(m.husbandId);
  }
  for (const c of children) {
    if (c.fatherId === personId && c.motherId) out.add(c.motherId);
    else if (c.motherId === personId && c.fatherId) out.add(c.fatherId);
  }
  out.delete(personId);
  return [...out];
}
