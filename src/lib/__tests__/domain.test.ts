import { describe, expect, it } from "vitest";
import { computeNasab } from "../nasab";
import { wouldCreateCycleIn } from "../cycle";
import {
  canAddRelation,
  canDeletePerson,
  canEditPerson,
  canVerify,
  kinshipOf,
  statusAfterEdit,
  type Actor,
  type Kin,
  type PersonLink,
  type RelationType,
} from "../policy";

describe("computeNasab", () => {
  it("bin for male", () => {
    expect(computeNasab({ gender: "L" }, { fullName: "Ahmad" })).toBe("bin Ahmad");
  });
  it("binti for female", () => {
    expect(computeNasab({ gender: "P" }, { fullName: "Ahmad" })).toBe("binti Ahmad");
  });
  it("empty without father", () => {
    expect(computeNasab({ gender: "L" }, null)).toBe("");
    expect(computeNasab({ gender: "P" }, undefined)).toBe("");
    expect(computeNasab({ gender: "P" }, { fullName: "  " })).toBe("");
  });
});

const member: Actor = { userId: "u1", personId: "me", role: "member", adminFamilyIds: [] };
const admin: Actor = { userId: "u2", personId: "adm", role: "family_admin", adminFamilyIds: ["f1"] };
const root: Actor = { userId: "u3", personId: "root", role: "superadmin", adminFamilyIds: [] };

describe("kinshipOf", () => {
  const people = new Map<string, PersonLink>(
    [
      { id: "gf", fatherId: "ggf", motherId: null },
      { id: "dad", fatherId: "gf", motherId: null },
      { id: "me", fatherId: "dad", motherId: "mom" },
      { id: "mom", fatherId: null, motherId: null },
      { id: "sis", fatherId: "dad", motherId: null },
      { id: "kid", fatherId: "me", motherId: null },
      { id: "uncle", fatherId: "gf", motherId: null },
      { id: "far", fatherId: null, motherId: null },
      { id: "ggf", fatherId: "gggf", motherId: null },
      { id: "gggf", fatherId: null, motherId: null },
    ].map((p) => [p.id, p]),
  );
  it.each([
    ["me", "self"],
    ["dad", "parent"],
    ["mom", "parent"],
    ["gf", "grandparent"],
    ["ggf", "ancestor"],
    ["gggf", "ancestor"],
    ["sis", "sibling"],
    ["kid", "child"],
    ["uncle", "other"],
    ["far", "other"],
    ["nobody", "other"],
  ])("%s is %s", (id, kin) => {
    expect(kinshipOf("me", id, people)).toBe(kin);
  });
});

describe("canAddRelation", () => {
  const anchor = { familyId: "f1" };
  const kins: Kin[] = ["self", "parent", "grandparent", "ancestor", "sibling", "child", "other"];
  const rels: RelationType[] = ["parent", "sibling", "child", "spouse"];

  it("member matrix", () => {
    for (const kin of kins) {
      for (const rel of rels) {
        let expected = false;
        if (kin === "self") expected = true;
        if (kin === "parent" || kin === "grandparent" || kin === "ancestor") expected = rel !== "sibling";
        expect(canAddRelation(member, anchor, kin, rel), `${kin}/${rel}`).toBe(expected);
      }
    }
  });
  it("family_admin only within own family", () => {
    for (const rel of rels) {
      expect(canAddRelation(admin, { familyId: "f1" }, "other", rel)).toBe(true);
      expect(canAddRelation(admin, { familyId: "f2" }, "other", rel)).toBe(false);
      expect(canAddRelation(admin, { familyId: null }, "other", rel)).toBe(false);
    }
  });
  it("family_admin outside family falls back to nothing even for self", () => {
    expect(canAddRelation(admin, { familyId: "f2" }, "self", "child")).toBe(false);
  });
  it("superadmin anywhere", () => {
    for (const kin of kins) for (const rel of rels) {
      expect(canAddRelation(root, { familyId: "zzz" }, kin, rel)).toBe(true);
    }
  });
});

describe("canVerify", () => {
  const target = { familyId: "f1", createdBy: "other-user" };
  it("superadmin verifies everything, including own data", () => {
    expect(canVerify(root, target, "other")).toBe(true);
    expect(canVerify(root, { ...target, createdBy: root.userId }, "other")).toBe(true);
  });
  it("family_admin within family only", () => {
    expect(canVerify(admin, target, "other")).toBe(true);
    expect(canVerify(admin, { ...target, familyId: "f2" }, "other")).toBe(false);
  });
  it("family_admin as kin outside family can verify close kin", () => {
    expect(canVerify(admin, { ...target, familyId: "f2" }, "child")).toBe(true);
  });
  it("individual: only parents, children, siblings", () => {
    const yes: Kin[] = ["parent", "child", "sibling"];
    for (const kin of ["self", "parent", "grandparent", "sibling", "child", "other"] as Kin[]) {
      expect(canVerify(member, target, kin), kin).toBe(yes.includes(kin));
    }
  });
  it("creator cannot verify own data unless superadmin", () => {
    expect(canVerify(member, { ...target, createdBy: member.userId }, "parent")).toBe(false);
    expect(canVerify(admin, { ...target, createdBy: admin.userId }, "other")).toBe(false);
  });
});

describe("canEditPerson / canDeletePerson", () => {
  it("member edits self and close kin, not strangers", () => {
    const p = { familyId: null, createdBy: "x" };
    expect(canEditPerson(member, p, "self")).toBe(true);
    expect(canEditPerson(member, p, "sibling")).toBe(true);
    expect(canEditPerson(member, p, "other")).toBe(false);
    expect(canEditPerson(member, { ...p, createdBy: member.userId }, "other")).toBe(true);
  });
  it("delete: creator only when not verified", () => {
    const p = { familyId: null, createdBy: member.userId, status: "pending" as const };
    expect(canDeletePerson(member, p)).toBe(true);
    expect(canDeletePerson(member, { ...p, status: "verified" })).toBe(false);
    expect(canDeletePerson(member, { ...p, createdBy: "x" })).toBe(false);
    expect(canDeletePerson(root, { ...p, status: "verified" })).toBe(true);
  });
});

describe("statusAfterEdit", () => {
  it("verified returns to pending", () => {
    expect(statusAfterEdit("verified")).toBe("pending");
  });
  it("rejected resubmits as pending", () => {
    expect(statusAfterEdit("rejected")).toBe("pending");
  });
  it("draft and pending unchanged", () => {
    expect(statusAfterEdit("draft")).toBe("draft");
    expect(statusAfterEdit("pending")).toBe("pending");
  });
});

describe("wouldCreateCycleIn", () => {
  // a -> b -> c (a is parent of b, b parent of c)
  const parents: Record<string, string[]> = { c: ["b"], b: ["a"], a: [] };
  const get = (id: string) => parents[id] ?? [];
  it("rejects self parent", () => {
    expect(wouldCreateCycleIn("a", "a", get)).toBe(true);
  });
  it("rejects making a descendant a parent", () => {
    expect(wouldCreateCycleIn("a", "c", get)).toBe(true);
    expect(wouldCreateCycleIn("a", "b", get)).toBe(true);
  });
  it("allows valid parent", () => {
    expect(wouldCreateCycleIn("c", "a", get)).toBe(false);
    expect(wouldCreateCycleIn("x", "c", get)).toBe(false);
  });
  it("terminates on existing loops", () => {
    const loop: Record<string, string[]> = { p: ["q"], q: ["p"] };
    expect(wouldCreateCycleIn("z", "p", (id) => loop[id] ?? [])).toBe(false);
  });
});
