import { describe, expect, it } from "vitest";
import { assertAddPath, availableAdditions, spouseIdsOf, type PathAnchor } from "../paths";
import { kinshipOf, type Actor, type PersonLink } from "../policy";

const member: Actor = { userId: "u1", personId: "me", role: "member", adminFamilyIds: [] };
const admin: Actor = { userId: "u2", personId: "adm", role: "family_admin", adminFamilyIds: ["f1"] };
const root: Actor = { userId: "u3", personId: "root", role: "superadmin", adminFamilyIds: [] };

const anchor = (o: Partial<PathAnchor> = {}): PathAnchor => ({
  familyId: "f1",
  fatherId: null,
  motherId: null,
  gender: "L",
  ...o,
});

describe("member with only themselves", () => {
  const a = availableAdditions(member, anchor(), "self", { spouseCount: 0 });
  it("can add father, mother and spouse", () => {
    expect(a.fatherAdd.allowed).toBe(true);
    expect(a.motherAdd.allowed).toBe(true);
    expect(a.spouse.allowed).toBe(true);
  });
  it("cannot add a sibling before a parent exists, with a reason", () => {
    expect(a.sibling.allowed).toBe(false);
    expect(a.sibling.reason).toBe("Tambahkan ayah atau ibu terlebih dahulu");
  });
  it("male without spouse cannot add a child; female can", () => {
    expect(a.child.allowed).toBe(false);
    expect(a.child.reason).toBe("Tambahkan istri terlebih dahulu");
    expect(availableAdditions(member, anchor({ gender: "P" }), "self", { spouseCount: 0 }).child.allowed).toBe(true);
    expect(availableAdditions(member, anchor(), "self", { spouseCount: 1 }).child.allowed).toBe(true);
  });
  it("sibling becomes available with one parent", () => {
    expect(availableAdditions(member, anchor({ motherId: "m" }), "self", { spouseCount: 0 }).sibling.allowed).toBe(true);
  });
});

describe("double parent", () => {
  it("is blocked per side with a reason", () => {
    const a = availableAdditions(member, anchor({ fatherId: "d" }), "self", { spouseCount: 0 });
    expect(a.fatherAdd).toEqual({ allowed: false, reason: "Ayah sudah ada" });
    expect(a.motherAdd.allowed).toBe(true);
    const r = assertAddPath(member, anchor({ motherId: "m" }), "self", "parent", { spouseCount: 0 }, "P");
    expect(r).toEqual({ ok: false, status: 409, message: "Ibu sudah ada" });
  });
});

describe("uncle path", () => {
  // me -> dad -> gf. Uncle (brother of dad) is a child of gf.
  const people = new Map<string, PersonLink>(
    [
      { id: "me", fatherId: null, motherId: null },
      { id: "dad", fatherId: null, motherId: null },
      { id: "gf", fatherId: null, motherId: null },
    ].map((p) => [p.id, p]),
  );
  const kinOf = (id: string) => kinshipOf("me", id, people);
  it("only me: must add parents first, nothing for gf yet", () => {
    expect(kinOf("gf")).toBe("other");
    expect(availableAdditions(member, anchor({ gender: "L" }), kinOf("gf"), { spouseCount: 0 }).child.allowed).toBe(false);
    expect(availableAdditions(member, anchor(), kinOf("me"), { spouseCount: 0 }).sibling.allowed).toBe(false);
  });
  it("after parents and grandparents, a child of the grandfather is allowed", () => {
    people.set("me", { id: "me", fatherId: "dad", motherId: null });
    people.set("dad", { id: "dad", fatherId: "gf", motherId: null });
    expect(kinOf("dad")).toBe("parent");
    expect(kinOf("gf")).toBe("grandparent");
    const gfAnchor = anchor({ gender: "L" });
    // grandfather needs a wife first (male anchor), then a child can be added
    expect(availableAdditions(member, gfAnchor, "grandparent", { spouseCount: 0 }).child.reason).toBe("Tambahkan istri terlebih dahulu");
    expect(availableAdditions(member, gfAnchor, "grandparent", { spouseCount: 1 }).child.allowed).toBe(true);
    expect(availableAdditions(member, anchor({ gender: "P" }), "grandparent", { spouseCount: 0 }).child.allowed).toBe(true);
  });
  it("members cannot add a child to a sibling, child or unrelated person", () => {
    for (const kin of ["sibling", "child", "other"] as const) {
      const r = assertAddPath(member, anchor({ gender: "P" }), kin, "child", { spouseCount: 1 });
      expect(r, kin).toEqual({ ok: false, status: 403, message: "Anda tidak berhak menambah relasi ini" });
    }
  });
  it("members can extend ancestors beyond grandparents", () => {
    expect(assertAddPath(member, anchor({ gender: "P" }), "ancestor", "child", { spouseCount: 0 }).ok).toBe(true);
    expect(assertAddPath(member, anchor(), "ancestor", "sibling", { spouseCount: 0 }).ok).toBe(false);
  });
});

describe("admins", () => {
  it("family admin has full role access in own family but still follows the flow", () => {
    const a = availableAdditions(admin, anchor(), "other", { spouseCount: 0 });
    expect(a.fatherAdd.allowed && a.motherAdd.allowed && a.spouse.allowed).toBe(true);
    expect(a.sibling.reason).toBe("Tambahkan ayah atau ibu terlebih dahulu");
    expect(availableAdditions(admin, anchor({ familyId: "f2" }), "other", { spouseCount: 0 }).spouse.allowed).toBe(false);
  });
  it("superadmin may add anywhere once the flow allows", () => {
    const a = availableAdditions(root, anchor({ familyId: "zzz", fatherId: "d", gender: "P" }), "other", { spouseCount: 0 });
    expect(a.sibling.allowed && a.child.allowed && a.spouse.allowed && a.motherAdd.allowed).toBe(true);
    expect(a.fatherAdd.allowed).toBe(false);
  });
});

describe("spouseIdsOf", () => {
  it("merges marriages and co-parents without duplicates", () => {
    const ids = spouseIdsOf(
      "a",
      [{ husbandId: "a", wifeId: "w1" }],
      [
        { fatherId: "a", motherId: "w1" },
        { fatherId: "a", motherId: "w2" },
        { fatherId: "a", motherId: null },
      ],
    );
    expect(ids.sort()).toEqual(["w1", "w2"]);
    expect(spouseIdsOf("w", [{ husbandId: "h", wifeId: "w" }], [])).toEqual(["h"]);
  });
});
