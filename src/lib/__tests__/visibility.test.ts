import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildGraph } from "../graph";
import { canVerify, type Actor, type PersonLink } from "../policy";
import { clearRateLimit, clientIp, isLimited, recordFailure, resetRateLimits } from "../rate-limit";
import { maskGraphPeople, visibleRelated, type VisibilityFields } from "../visibility";

const db = vi.hoisted(() => ({
  person: { findUnique: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
  verification: { findMany: vi.fn(), create: vi.fn() },
  auditLog: { create: vi.fn() },
}));
vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));

const member: Actor = { userId: "u1", personId: "me", role: "member", adminFamilyIds: [] };
const root: Actor = { userId: "u9", personId: "root", role: "superadmin", adminFamilyIds: [] };

const rel = (id: string, over: Partial<VisibilityFields> = {}) => ({
  id,
  fullName: `Name ${id}`,
  gender: "L" as const,
  familyId: null,
  createdBy: "someone",
  updatedBy: null,
  status: "verified" as const,
  ...over,
});
const links = new Map<string, PersonLink>([
  ["me", { id: "me", fatherId: "dad", motherId: null }],
  ["dad", { id: "dad", fatherId: null, motherId: null }],
  ["far", { id: "far", fatherId: null, motherId: null }],
]);

describe("visibleRelated", () => {
  it("reduces a verified relation to id, name and gender only", () => {
    const withSecrets = { ...rel("far"), phone: "0812", notes: "secret" };
    expect(visibleRelated(member, withSecrets, links)).toEqual({ id: "far", fullName: "Name far", gender: "L", photo: null });
  });
  it("hides an unverified relation from an unrelated member", () => {
    expect(visibleRelated(member, rel("far", { status: "pending" }), links)).toBeNull();
  });
  it("shows an unverified parent record to the member", () => {
    expect(visibleRelated(member, rel("dad", { status: "pending" }), links)?.id).toBe("dad");
  });
  it("shows everything to a superadmin and handles null", () => {
    expect(visibleRelated(root, rel("far", { status: "draft" }), links)?.id).toBe("far");
    expect(visibleRelated(member, null, links)).toBeNull();
  });
});

describe("maskGraphPeople", () => {
  const people = [
    { ...rel("me"), fatherId: "dad", motherId: null },
    { ...rel("far", { status: "pending" }), fatherId: null, motherId: null },
    { ...rel("dad", { status: "pending", createdBy: "u1" }), fatherId: null, motherId: null },
  ];
  it("blanks names of people the actor may not view", () => {
    const masked = maskGraphPeople(member, people, links);
    expect(masked.map((p) => p.fullName)).toEqual(["Name me", "", "Name dad"]);
  });
  it("produces anonymous nodes without leaking a hidden father into nasab", () => {
    const masked = maskGraphPeople(member, [
      { ...rel("far", { status: "pending" }), fatherId: null, motherId: null },
      { ...rel("kid"), fatherId: "far", motherId: null },
    ], links);
    const g = buildGraph(masked, [], "kid", { up: 1, down: 0, verifiedOnly: false });
    const far = g.nodes.find((n) => n.id === "far");
    expect(far?.name).toBe("(menunggu verifikasi)");
    expect(g.nodes.find((n) => n.id === "kid")?.nasab).toBe("");
  });
});

describe("canVerify with edit history", () => {
  const person = { familyId: null, createdBy: "x", updatedBy: "y" };
  it("blocks anyone who ever submitted a change, not just the last editor", () => {
    expect(canVerify(member, { ...person, editors: ["u1", "y"] }, "sibling")).toBe(false);
    expect(canVerify(member, { ...person, editors: ["y"] }, "sibling")).toBe(true);
  });
  it("does not apply to superadmin", () => {
    expect(canVerify(root, { ...person, editors: ["u9"] }, "other")).toBe(true);
  });
});

describe("failure based limiter", () => {
  beforeEach(() => resetRateLimits());
  it("limits only after enough recorded failures and can be cleared", () => {
    for (let i = 0; i < 3; i++) recordFailure("k", 1000, 0);
    expect(isLimited("k", 3, 10)).toBe(true);
    expect(isLimited("k", 4, 10)).toBe(false);
    expect(isLimited("k", 3, 2000)).toBe(false);
    clearRateLimit("k");
    expect(isLimited("k", 3, 10)).toBe(false);
  });
});

describe("clientIp", () => {
  const req = new Request("http://x", { headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" } });
  it("ignores forwarding headers unless the proxy is trusted", () => {
    expect(clientIp(req, false)).toBe("direct");
    expect(clientIp(req, true)).toBe("1.2.3.4");
  });
});

describe("service level (mocked Prisma)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("verifyPerson refuses a user who edited an earlier version", async () => {
    const { verifyPerson } = await import("../services/persons");
    db.person.findUnique.mockResolvedValue({ id: "p", status: "pending", familyId: null, createdBy: "a", updatedBy: "b" });
    db.person.findMany.mockResolvedValue([{ id: "p", fatherId: null, motherId: null }, { id: "me", fatherId: null, motherId: null }]);
    db.verification.findMany.mockResolvedValue([{ personId: "p", actorId: "u1" }]);
    await expect(verifyPerson({ ...member, personId: "me" }, "p", "approve", null)).rejects.toMatchObject({ status: 403 });
    expect(db.person.updateMany).not.toHaveBeenCalled();
  });

  it("getPersonDetail returns relations without contact data and drops hidden ones", async () => {
    const { getPersonDetail } = await import("../services/persons");
    db.person.findUnique.mockResolvedValue({
      ...rel("far"),
      phone: "0811",
      notes: "n",
      father: rel("gf", { status: "pending" }),
      mother: rel("mom"),
      fatherOf: [rel("kid"), rel("hidden", { status: "draft" })],
      motherOf: [],
      husbandIn: [],
      wifeIn: [],
    });
    db.person.findMany.mockResolvedValue([{ id: "me", fatherId: "dad", motherId: null }, { id: "far", fatherId: null, motherId: null }]);
    const d = await getPersonDetail(member, "far");
    expect(d?.father).toBeNull();
    expect(d?.mother).toEqual({ id: "mom", fullName: "Name mom", gender: "L", photo: null });
    expect(d?.children.map((c) => c.id)).toEqual(["kid"]);
    expect(d?.person.phone ?? null).toBeNull();
  });
});
