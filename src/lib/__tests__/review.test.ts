import { describe, expect, it } from "vitest";
import {
  canAssignFamily,
  canLinkExisting,
  canSeeContact,
  canVerify,
  canViewPerson,
  type Actor,
} from "../policy";
import { rateLimit, resetRateLimits } from "../rate-limit";
import { findParentConflict } from "../merge";
import { updatePersonSchema } from "../schemas";

const member: Actor = { userId: "u1", personId: "me", role: "member", adminFamilyIds: [] };
const admin: Actor = { userId: "u2", personId: "adm", role: "family_admin", adminFamilyIds: ["f1"] };
const root: Actor = { userId: "u3", personId: "root", role: "superadmin", adminFamilyIds: [] };
const person = { familyId: null, createdBy: "other", updatedBy: null as string | null };

describe("canVerify with last editor", () => {
  it("blocks the last editor even if not the creator", () => {
    expect(canVerify(member, { ...person, updatedBy: "u1" }, "sibling")).toBe(false);
    expect(canVerify(member, person, "sibling")).toBe(true);
  });
  it("blocks approving own person record, including family admins", () => {
    expect(canVerify(admin, { ...person, familyId: "f1" }, "self")).toBe(false);
    expect(canVerify(admin, { ...person, familyId: "f1" }, "other")).toBe(true);
  });
  it("superadmin is exempt", () => {
    expect(canVerify(root, { ...person, createdBy: "u3", updatedBy: "u3" }, "self")).toBe(true);
  });
});

describe("canLinkExisting", () => {
  const anchor = { familyId: "f1" };
  const t = (o: Partial<{ familyId: string | null; createdBy: string | null; status: "pending" | "verified" }>) => ({
    familyId: null as string | null,
    createdBy: "other" as string | null,
    status: "pending" as "pending" | "verified",
    ...o,
  });
  it("members link people they created", () => {
    expect(canLinkExisting(member, t({}), { familyId: null })).toBe(false);
    expect(canLinkExisting(member, t({ createdBy: "u1" }), { familyId: null })).toBe(true);
  });
  it("members link verified people of the anchor's family only", () => {
    expect(canLinkExisting(member, t({ familyId: "f1", status: "verified" }), anchor)).toBe(true);
    expect(canLinkExisting(member, t({ familyId: "f1", status: "pending" }), anchor)).toBe(false);
    expect(canLinkExisting(member, t({ familyId: "f2", status: "verified" }), anchor)).toBe(false);
    expect(canLinkExisting(member, t({ familyId: null, status: "verified" }), { familyId: null })).toBe(false);
  });
  it("family admin is limited to own families", () => {
    expect(canLinkExisting(admin, t({ familyId: "f2" }), anchor)).toBe(false);
    expect(canLinkExisting(admin, t({ familyId: "f1" }), anchor)).toBe(true);
    expect(canLinkExisting(root, t({ familyId: "f2" }), anchor)).toBe(true);
  });
});

describe("visibility", () => {
  it("hides unverified records and contact data from unrelated members", () => {
    const p = { ...person, status: "pending" as const };
    expect(canViewPerson(member, p, "other")).toBe(false);
    expect(canViewPerson(member, { ...p, status: "verified" }, "other")).toBe(true);
    expect(canViewPerson(member, p, "child")).toBe(true);
    expect(canSeeContact(member, person, "other")).toBe(false);
    expect(canSeeContact(member, person, "parent")).toBe(true);
  });
});

describe("canAssignFamily", () => {
  it("members cannot, family admins only within their families", () => {
    expect(canAssignFamily(member, null, "f1")).toBe(false);
    expect(canAssignFamily(admin, null, "f1")).toBe(true);
    expect(canAssignFamily(admin, "f2", "f1")).toBe(false);
    expect(canAssignFamily(admin, "f1", null)).toBe(false);
    expect(canAssignFamily(root, "f2", null)).toBe(true);
  });
});

describe("updatePersonSchema familyId", () => {
  const base = { fullName: "A", gender: "L" };
  it("keeps undefined, clears with empty string", () => {
    expect(updatePersonSchema.parse(base).familyId).toBeUndefined();
    expect(updatePersonSchema.parse({ ...base, familyId: "" }).familyId).toBeNull();
    expect(updatePersonSchema.parse({ ...base, familyId: " f1 " }).familyId).toBe("f1");
  });
});

describe("findParentConflict", () => {
  it("reports differing parents only", () => {
    expect(findParentConflict({ fatherId: "a", motherId: null }, { fatherId: "b", motherId: null })).toMatch(/Ayah/);
    expect(findParentConflict({ fatherId: null, motherId: "a" }, { fatherId: null, motherId: "b" })).toMatch(/Ibu/);
    expect(findParentConflict({ fatherId: "a", motherId: null }, { fatherId: "a", motherId: "m" })).toBeNull();
    expect(findParentConflict({ fatherId: null, motherId: null }, { fatherId: "b", motherId: null })).toBeNull();
  });
});

describe("rateLimit", () => {
  it("allows up to the limit per window then resets", () => {
    resetRateLimits();
    expect([1, 2, 3].map(() => rateLimit("k", 2, 1000, 0))).toEqual([true, true, false]);
    expect(rateLimit("k", 2, 1000, 1001)).toBe(true);
    expect(rateLimit("other", 2, 1000, 0)).toBe(true);
  });
});
