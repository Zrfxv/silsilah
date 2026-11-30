// Service tests against a small in-memory fake of the Prisma calls persons.ts uses.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;
const db = vi.hoisted(() => ({
  persons: [] as Row[],
  marriages: [] as Row[],
  verifications: [] as Row[],
  users: [] as Row[],
  audits: [] as Row[],
  seq: 0,
  /** Runs at the start of every transaction, to simulate a concurrent request. */
  onTransaction: null as null | (() => void),
}));

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("next/server", () => ({ NextResponse: { json: vi.fn() } }));
vi.mock("@/lib/password-setup", () => ({ sendPasswordSetup: vi.fn() }));
vi.mock("@/lib/photo-store", () => ({ deletePhotoFile: vi.fn() }));
vi.mock("@/lib/photo", () => ({ uploadDir: () => "/tmp" }));
vi.mock("@/lib/cycle", async () => {
  const { wouldCreateCycleIn } = await vi.importActual<typeof import("../cycle")>("../cycle");
  return {
    wouldCreateCycleIn,
    wouldCreateCycle: async (childId: string, parentId: string) =>
      wouldCreateCycleIn(childId, parentId, (id) => {
        const p = db.persons.find((x) => x.id === id);
        return [p?.fatherId, p?.motherId].filter(Boolean) as string[];
      }),
  };
});
vi.mock("@/lib/db", () => {
  const matches = (row: Row, where: Row = {}): boolean =>
    Object.entries(where).every(([k, v]) => {
      if (k === "OR") return (v as Row[]).some((w) => matches(row, w));
      if (v && typeof v === "object" && "in" in v) return (v.in as unknown[]).includes(row[k]);
      return row[k] === v;
    });
  const withFather = (p: Row, include?: Row) => {
    const out: Row = include?.father ? { ...p, father: db.persons.find((x) => x.id === p.fatherId) ?? null } : { ...p };
    if (include?.mother) out.mother = db.persons.find((x) => x.id === p.motherId) ?? null;
    if (include?.fatherOf) out.fatherOf = db.persons.filter((x) => x.fatherId === p.id);
    if (include?.motherOf) out.motherOf = db.persons.filter((x) => x.motherId === p.id);
    if (include?.husbandIn) out.husbandIn = [];
    if (include?.wifeIn) out.wifeIn = [];
    if (include?.user) out.user = db.users.find((u) => u.personId === p.id) ?? null;
    return out;
  };
  const prisma: any = {
    person: {
      findUnique: async ({ where, include }: Row) => {
        const p = db.persons.find((x) => x.id === where.id);
        return p ? withFather(p, include) : null;
      },
      findMany: async ({ where, include }: Row = {}) => db.persons.filter((p) => matches(p, where)).map((p) => withFather(p, include)),
      updateMany: async ({ where, data }: Row) => {
        const rows = db.persons.filter((p) => matches(p, where));
        rows.forEach((r) => Object.assign(r, data));
        return { count: rows.length };
      },
      update: async ({ where, data }: Row) => {
        const row = db.persons.find((x) => x.id === where.id) as Row;
        Object.assign(row, data);
        return { ...row };
      },
      count: async ({ where }: Row) => db.persons.filter((p) => matches(p, where)).length,
      delete: async ({ where }: Row) => {
        db.persons = db.persons.filter((p) => p.id !== where.id);
      },
      create: async ({ data }: Row) => {
        const row = { photo: null, updatedBy: null, fatherId: null, motherId: null, ...data, id: `n${++db.seq}` };
        db.persons.push(row);
        return { ...row };
      },
    },
    marriage: {
      findMany: async ({ where }: Row) => db.marriages.filter((m) => matches(m, where)),
      create: async ({ data }: Row) => {
        const row = { ...data, id: `m${++db.seq}` };
        db.marriages.push(row);
        return row;
      },
      findFirst: async ({ where }: Row) => db.marriages.find((m) => matches(m, where)) ?? null,
      findUnique: async ({ where }: Row) => db.marriages.find((m) => m.id === where.id) ?? null,
      delete: async ({ where }: Row) => {
        db.marriages = db.marriages.filter((m) => m.id !== where.id);
      },
    },
    user: { findUnique: async ({ where }: Row) => db.users.find((u) => Object.entries(where).every(([k, v]) => u[k] === v)) ?? null, create: async () => ({ id: "unew" }) },
    family: { findUnique: async ({ where }: Row) => ({ id: where.id }) },
    verification: {
      create: async ({ data }: Row) => void db.verifications.push(data),
      findFirst: async ({ where }: Row) =>
        db.verifications.filter((v) => matches(v, where)).sort((a, b) => +b.createdAt - +a.createdAt)[0] ?? null,
    },
    auditLog: { create: async ({ data }: Row) => void db.audits.push(data) },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      db.onTransaction?.();
      const snapshot = [structuredClone(db.persons), structuredClone(db.marriages)] as const;
      try {
        return await fn(prisma);
      } catch (e) {
        db.persons = snapshot[0];
        db.marriages = snapshot[1];
        throw e;
      }
    },
  };
  return { prisma };
});

import type { Actor } from "../policy";
import { addMarriage, addRelation, deleteMarriage, deletePerson, getPersonDetail, findDuplicateCandidates, markEdited, setParent, updatePerson } from "../services/persons";
import { ServiceError } from "../services/common";

const actor: Actor = { userId: "u1", personId: "me", role: "member", adminFamilyIds: [] };

function person(id: string, over: Row = {}): Row {
  return {
    id, fullName: id, gender: "L", status: "verified", familyId: "f1", createdBy: "someone", updatedBy: null,
    fatherId: null, motherId: null, photo: null, birthDate: null, deathDate: null, phone: null, notes: null, ...over,
  };
}
const input = (type: string, fullName: string, gender: "L" | "P", extra: Row = {}): any => ({
  type, fatherName: null, person: { fullName, gender, birthDate: null, deathDate: null, phone: null, notes: null, familyId: null }, ...extra,
});
const byId = (id: string) => db.persons.find((p) => p.id === id) as Row;
const fails = async (p: Promise<unknown>, status: number, code?: string) => {
  const e = await p.then(() => null, (x) => x);
  expect(e).toBeInstanceOf(ServiceError);
  expect(e.status).toBe(status);
  if (code) expect(e.code).toBe(code);
  return e as ServiceError;
};

beforeEach(() => {
  db.seq = 0;
  db.onTransaction = null;
  db.verifications = [];
  db.users = [];
  db.audits = [];
  db.marriages = [{ id: "mg", husbandId: "grandpa", wifeId: "grandma", status: "married" }];
  db.persons = [
    person("me", { fatherId: "dad", motherId: "mom", createdBy: "u1" }),
    person("dad", { fullName: "Ahmad", fatherId: "grandpa", motherId: "grandma" }),
    person("mom", { gender: "P" }),
    person("grandpa", { fullName: "Hasan" }),
    person("grandma", { gender: "P" }),
    person("stranger", { fullName: "Orang Lain" }),
    person("strangerWife", { gender: "P" }),
  ];
});

describe("linking an existing person", () => {
  it("refuses a verified person of the family who is not the actor's kin, and changes nothing", async () => {
    await fails(addRelation(actor, "me", { type: "sibling", existingPersonId: "stranger", fatherName: null }), 403);
    expect(byId("stranger")).toMatchObject({ status: "verified", fatherId: null, updatedBy: null });
  });

  it("refuses setParent for such a person", async () => {
    await fails(setParent(actor, "grandma", "stranger"), 403);
    expect(byId("grandma").fatherId).toBeNull();
  });

  it("does not un-verify a spouse the actor links, and creates the marriage", async () => {
    db.persons.push(person("mine", { gender: "P", createdBy: "u1" }));
    await addRelation(actor, "me", { type: "spouse", existingPersonId: "mine", fatherName: null });
    expect(byId("mine").status).toBe("verified");
    expect(db.marriages.some((m) => m.husbandId === "me" && m.wifeId === "mine")).toBe(true);
  });

  it("refuses to marry an own ancestor", async () => {
    db.persons.push(person("x", { gender: "P", createdBy: "u1", fatherId: "me" }));
    // x is a child of me: marrying her to me is refused (descendant)
    await fails(addRelation(actor, "me", { type: "spouse", existingPersonId: "x", fatherName: null }), 409);
  });
});

describe("legacy addMarriage", () => {
  it("goes through the same checks", async () => {
    await fails(addMarriage(actor, "me", { spouseId: "strangerWife", status: "married" } as any), 403);
    await fails(addMarriage(actor, "me", { spouseId: "me", status: "married" } as any), 400);
    expect(db.marriages).toHaveLength(1);
  });
  it("marries a person the actor created, once", async () => {
    db.persons.push(person("mine", { gender: "P", createdBy: "u1" }));
    await addMarriage(actor, "me", { spouseId: "mine", status: "married" } as any);
    await fails(addMarriage(actor, "me", { spouseId: "mine", status: "married" } as any), 409);
  });
});

describe("otherParentId and spouses", () => {
  it("uses the chosen co-parent for a child of the grandfather", async () => {
    const child = await addRelation(actor, "grandpa", input("child", "Paman", "L", { otherParentId: "grandma" }));
    expect(byId(child.id)).toMatchObject({ fatherId: "grandpa", motherId: "grandma" });
  });

  it("rejects a co-parent who is not a spouse of the anchor", async () => {
    await fails(addRelation(actor, "grandpa", input("child", "Paman", "L", { otherParentId: "mom" })), 400);
  });

  it("asks for the mother when the father has several spouses", async () => {
    db.marriages.push({ id: "m2", husbandId: "grandpa", wifeId: "mom", status: "married" });
    await fails(addRelation(actor, "grandpa", input("child", "Paman", "L")), 400);
  });

  it("still adds a child when the only spouse is a record the actor cannot view", async () => {
    db.persons.push(person("hidden", { gender: "P", status: "pending", createdBy: "other" }));
    byId("dad").motherId = "hidden";
    db.marriages = [{ id: "mh", husbandId: "grandpa", wifeId: "hidden", status: "married" }];
    const child = await addRelation(actor, "grandpa", input("child", "Paman", "L"));
    expect(byId(child.id)).toMatchObject({ fatherId: "grandpa", motherId: "hidden" });
  });

  it("requires a wife before a child of a man", async () => {
    db.marriages = [];
    byId("dad").motherId = null;
    await fails(addRelation(actor, "grandpa", input("child", "Paman", "L")), 409);
  });
});

describe("duplicate check", () => {
  it("answers 409 with ranked candidates when a same-name person exists", async () => {
    db.persons.push(person("b1", { fullName: "Budi", fatherId: "dad" }));
    const e = await fails(addRelation(actor, "me", input("sibling", "budi", "L")), 409, "DUPLICATE_CANDIDATES");
    expect((e.data as any).candidates[0]).toMatchObject({ id: "b1", match: "match" });
    expect(db.persons.filter((p) => p.fullName.toLowerCase() === "budi")).toHaveLength(1);
  });

  it("creates when confirmNew is set or the father differs", async () => {
    db.persons.push(person("z", { fullName: "Zainal" }), person("b1", { fullName: "Budi", fatherId: "z" }));
    await addRelation(actor, "me", input("sibling", "Budi", "L"));
    db.persons.push(person("b2", { fullName: "Candra", fatherId: "dad" }));
    await addRelation(actor, "me", input("sibling", "Candra", "L", { confirmNew: true }));
    expect(db.persons.filter((p) => p.fullName === "Candra")).toHaveLength(2);
  });

  it("finds a match among hundreds of same-first-name people and across diacritics", async () => {
    for (let i = 0; i < 300; i++) db.persons.push(person(`m${i}`, { fullName: `Muhammad Nomor${i}` }));
    db.persons.push(person("target", { fullName: "Muḥammad Ali", fatherId: "dad" }));
    const found = await findDuplicateCandidates(actor, { fullName: "Muhammad Ali", fatherName: "Ahmad" });
    expect(found.map((c) => c.id)).toEqual(["target"]);
    expect(found[0].match).toBe("match");
  });

  it("never reports people the actor cannot view", async () => {
    db.persons.push(person("h", { fullName: "Rahasia", status: "pending", createdBy: "other" }));
    expect(await findDuplicateCandidates(actor, { fullName: "Rahasia" })).toEqual([]);
  });
});

describe("rename", () => {
  const rename = (name: string, extra: Row = {}) =>
    updatePerson(actor, "me", { fullName: name, gender: "L", birthDate: null, deathDate: null, phone: null, notes: null, fatherName: null, ...extra } as any);

  it("asks about duplicates when the name changes to an existing one", async () => {
    db.persons.push(person("b1", { fullName: "Budi", fatherId: "dad" }));
    await fails(rename("Budi"), 409, "DUPLICATE_CANDIDATES");
    expect(byId("me").fullName).toBe("me");
    await rename("Budi", { confirmNew: true });
    expect(byId("me").fullName).toBe("Budi");
  });

  it("does not compare a person with themselves", async () => {
    await rename("ME");
    expect(byId("me").fullName).toBe("ME");
  });
});

describe("concurrent changes", () => {
  it("markEdited refuses to overwrite a parent set after the snapshot", async () => {
    db.persons.push(person("kid"));
    const stale = { ...byId("kid") } as any;
    byId("kid").fatherId = "dad";
    const { prisma } = await import("@/lib/db");
    await fails(prisma.$transaction((tx) => markEdited(tx, actor, stale, { fatherId: "grandpa" })), 409);
    expect(byId("kid").fatherId).toBe("dad");
  });

  it("rolls back the new parent when another request filled the slot first", async () => {
    db.persons = db.persons.map((p) => (p.id === "me" ? { ...p, fatherId: null } : p));
    db.onTransaction = () => {
      byId("me").fatherId = "grandpa";
    };
    await fails(addRelation(actor, "me", input("parent", "Ayah Baru", "L")), 409);
    expect(db.persons.some((p) => p.fullName === "Ayah Baru")).toBe(false);
    expect(byId("me").fatherId).toBe("grandpa");
  });

  it("does not duplicate a marriage between the same parents", async () => {
    db.persons.push(person("kid2", { motherId: "mom" }));
    await addRelation(actor, "me", input("sibling", "Adik", "L"));
    await addRelation(actor, "me", input("sibling", "Adik2", "P", { confirmNew: true }));
    expect(db.marriages.filter((m) => m.husbandId === "dad" && m.wifeId === "mom")).toHaveLength(1);
  });
  it("does not add a second row when the couple has one in any status", async () => {
    db.marriages.push({ id: "old", husbandId: "dad", wifeId: "mom", status: "divorced" });
    const before = db.marriages.length;
    await addRelation(actor, "me", input("sibling", "Adik3", "L", { confirmNew: true }));
    expect(db.marriages.length).toBe(before);
  });
});

describe("deleteMarriage rights", () => {
  const del = (anchorId: string, id: string, a: Actor = actor) => deleteMarriage(a, anchorId, id);

  it("refuses a member for grandparents' marriage and keeps the row", async () => {
    await fails(del("grandpa", "mg"), 403);
    expect(db.marriages.some((m) => m.id === "mg")).toBe(true);
  });

  it("allows a member for their parents' marriage and audits it", async () => {
    db.marriages.push({ id: "mp", husbandId: "dad", wifeId: "mom", status: "married" });
    await del("dad", "mp");
    expect(db.marriages.some((m) => m.id === "mp")).toBe(false);
    expect(db.audits.at(-1)).toMatchObject({ action: "marriage.delete", entityId: "mp", data: { husbandId: "dad", wifeId: "mom" } });
  });

  it("allows a family admin for grandparents", async () => {
    const admin: Actor = { userId: "ua", personId: "stranger", role: "family_admin", adminFamilyIds: ["f1"] };
    await del("grandpa", "mg", admin);
    expect(db.marriages).toHaveLength(0);
  });
});

describe("parent added to a verified ancestor", () => {
  it("keeps the ancestor verified and visible, and the new parent pending", async () => {
    const created = await addRelation(actor, "grandpa", input("parent", "Buyut", "L"));
    expect(byId("grandpa")).toMatchObject({ status: "verified", fatherId: created.id });
    expect(byId(created.id).status).not.toBe("verified");
  });

  it("still re-queues the actor's own record", async () => {
    byId("me").fatherId = null;
    await addRelation(actor, "me", input("parent", "Ayah Baru", "L"));
    expect(byId("me").status).toBe("pending");
  });
});

describe("candidate canLink", () => {
  it("is false for a verified stranger and true for the actor's own creation or kin", async () => {
    db.persons.push(person("s2", { fullName: "Samaran" }), person("s3", { fullName: "Samaran", createdBy: "u1" }));
    const found = await findDuplicateCandidates(actor, { fullName: "Samaran" });
    expect(Object.fromEntries(found.map((c) => [c.id, c.canLink]))).toEqual({ s2: false, s3: true });
    expect(await findDuplicateCandidates(actor, { fullName: "Ahmad" })).toMatchObject([{ id: "dad", canLink: true }]);
  });
});

describe("marriage rules", () => {
  it("lets a divorced couple marry again", async () => {
    db.persons.push(person("ex", { gender: "P", createdBy: "u1" }));
    db.marriages.push({ id: "old", husbandId: "me", wifeId: "ex", status: "divorced" });
    await addMarriage(actor, "me", { spouseId: "ex", status: "married" } as any);
    expect(db.marriages.filter((m) => m.husbandId === "me" && m.wifeId === "ex")).toHaveLength(2);
    await fails(addMarriage(actor, "me", { spouseId: "ex", status: "married" } as any), 409);
  });

  it("rejects a sibling as spouse", async () => {
    db.persons.push(person("sis", { gender: "P", createdBy: "u1", fatherId: "dad" }));
    await fails(addMarriage(actor, "me", { spouseId: "sis", status: "married" } as any), 409);
  });
});

describe("deletePerson guards", () => {
  const admin: Actor = { userId: "ua", personId: "someoneElse", role: "family_admin", adminFamilyIds: ["f1"] };
  const root: Actor = { userId: "us", personId: "rootPerson", role: "superadmin", adminFamilyIds: [] };

  it("refuses a person who still has children, even for a superadmin", async () => {
    const e = await fails(deletePerson(root, "dad"), 409);
    expect(e.message).toContain("masih punya anak");
    await fails(deletePerson(admin, "mom"), 409);
    expect(byId("dad")).toBeTruthy();
    expect(byId("me").fatherId).toBe("dad");
  });

  it("refuses to delete the actor's own person", async () => {
    await fails(deletePerson({ ...admin, personId: "stranger" }, "stranger"), 409);
    expect(byId("stranger")).toBeTruthy();
  });

  it("only lets a superadmin delete a person with a login account", async () => {
    db.users = [{ id: "ux", personId: "stranger", email: "x@example.com" }];
    await fails(deletePerson(admin, "stranger"), 403);
    expect(byId("stranger")).toBeTruthy();
    await deletePerson(root, "stranger");
    expect(db.persons.some((p) => p.id === "stranger")).toBe(false);
  });

  it("deletes a childless person without an account", async () => {
    await deletePerson(admin, "stranger");
    expect(db.persons.some((p) => p.id === "stranger")).toBe(false);
    expect(db.audits.some((a) => a.action === "person.delete")).toBe(true);
  });
});

describe("getPersonDetail extras", () => {
  const admin: Actor = { userId: "ua", personId: "someoneElse", role: "family_admin", adminFamilyIds: ["f1"] };

  it("reports whether the person has an account without exposing the email", async () => {
    db.users = [{ id: "ux", personId: "stranger", email: "secret@example.com" }];
    const withAccount = await getPersonDetail(admin, "stranger");
    expect(withAccount?.hasAccount).toBe(true);
    expect(JSON.stringify(withAccount)).not.toContain("secret@example.com");
    expect((await getPersonDetail(admin, "mom"))?.hasAccount).toBe(false);
  });

  it("shows the latest rejection reason to someone who can edit the record", async () => {
    byId("me").status = "rejected";
    db.verifications = [
      { personId: "me", action: "reject", note: "lama", createdAt: new Date(1000) },
      { personId: "me", action: "reject", note: "Tanggal lahir tidak cocok", createdAt: new Date(2000) },
    ];
    const detail = await getPersonDetail(actor, "me");
    expect(detail?.rejection).toEqual({ note: "Tanggal lahir tidak cocok", at: new Date(2000) });
  });

  it("has no rejection for a verified record, or for someone who cannot edit it", async () => {
    db.verifications = [{ personId: "me", action: "reject", note: "x", createdAt: new Date(1000) }];
    expect((await getPersonDetail(actor, "me"))?.rejection).toBeNull();
    byId("stranger").status = "rejected";
    db.verifications = [{ personId: "stranger", action: "reject", note: "x", createdAt: new Date(1000) }];
    // rejected records are hidden from people who cannot edit or verify them
    expect(await getPersonDetail(actor, "stranger")).toBeNull();
  });
});

describe("email on new people", () => {
  it("refuses an email from an ordinary member and creates nothing", async () => {
    const before = db.persons.length;
    const e = await fails(
      addRelation(actor, "me", input("sibling", "Anak Baru", "L", { person: { fullName: "Anak Baru", gender: "L", email: "baru@example.com" } })),
      403,
    );
    expect(e.message).toContain("admin");
    expect(db.persons).toHaveLength(before);
  });
});
