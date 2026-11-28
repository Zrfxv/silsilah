import { describe, expect, it } from "vitest";
import { buildGraph, layoutGraph, type GraphPerson } from "../graph";

const p = (id: string, gender: "L" | "P", fatherId: string | null = null, motherId: string | null = null, status: GraphPerson["status"] = "verified"): GraphPerson => ({
  id, fullName: id, gender, fatherId, motherId, status,
});

const people = [
  p("gf", "L"), p("gm", "P"), p("ggf", "L"),
  p("dad", "L", "gf", "gm"), p("mom", "P"),
  p("me", "L", "dad", "mom"), p("wife", "P"),
  p("kid", "L", "me", "wife"), p("kidWife", "P"),
  p("grandkid", "P", "kid", "kidWife"),
  p("greatKid", "L", "grandkid", null),
  p("sis", "P", "dad", "mom"),
];
const marriages = [
  { id: "m1", husbandId: "me", wifeId: "wife" },
  { id: "m2", husbandId: "kid", wifeId: "kidWife" },
  { id: "m3", husbandId: "dad", wifeId: "mom" },
];

describe("buildGraph", () => {
  const g = buildGraph(people, marriages, "me", { up: 2, down: 2, verifiedOnly: false });
  const ids = g.nodes.map((n) => n.id).sort();

  it("includes person, spouse, parents, grandparents, children, grandchildren, child's spouse", () => {
    expect(ids).toEqual(["dad", "gf", "gm", "grandkid", "kid", "kidWife", "me", "mom", "wife"]);
  });

  it("excludes siblings, great-grandparents and great-grandchildren", () => {
    expect(ids).not.toContain("sis");
    expect(ids).not.toContain("greatKid");
  });

  it("sets levels", () => {
    const lv = Object.fromEntries(g.nodes.map((n) => [n.id, n.level]));
    expect(lv).toMatchObject({ gf: -2, dad: -1, mom: -1, me: 0, wife: 0, kid: 1, kidWife: 1, grandkid: 2 });
  });

  it("has parent and spouse edges", () => {
    expect(g.edges).toContainEqual({ id: "parent:dad:me", type: "parent", source: "dad", target: "me" });
    expect(g.edges).toContainEqual({ id: "parent:mom:me", type: "parent", source: "mom", target: "me" });
    expect(g.edges).toContainEqual({ id: "spouse:m1", type: "spouse", source: "me", target: "wife" });
    expect(g.edges).toContainEqual({ id: "spouse:m2", type: "spouse", source: "kid", target: "kidWife" });
    expect(g.edges.find((e) => e.id === "parent:kid:grandkid")).toBeTruthy();
    expect(g.edges.find((e) => e.id === "parent:kidWife:grandkid")).toBeTruthy();
    expect(g.edges.every((e) => ids.includes(e.source) && ids.includes(e.target))).toBe(true);
  });

  it("computes nasab", () => {
    expect(g.nodes.find((n) => n.id === "me")?.nasab).toBe("bin dad");
    expect(g.nodes.find((n) => n.id === "grandkid")?.nasab).toBe("binti kid");
  });

  it("respects depth", () => {
    const small = buildGraph(people, marriages, "me", { up: 1, down: 0, verifiedOnly: false });
    expect(small.nodes.map((n) => n.id).sort()).toEqual(["dad", "me", "mom", "wife"]);
    const deep = buildGraph(people, marriages, "me", { up: 0, down: 3, verifiedOnly: false });
    expect(deep.nodes.map((n) => n.id)).toContain("greatKid");
  });

  it("filters unverified when verifiedOnly", () => {
    const mixed = people.map((x) => (x.id === "kid" ? { ...x, status: "pending" as const } : x));
    const v = buildGraph(mixed, marriages, "me", { up: 2, down: 2, verifiedOnly: true });
    const vi = v.nodes.map((n) => n.id);
    expect(vi).not.toContain("kid");
    expect(vi).not.toContain("grandkid");
  });

  it("returns empty for unknown focus", () => {
    expect(buildGraph(people, marriages, "zzz", { up: 2, down: 2, verifiedOnly: false })).toEqual({ nodes: [], edges: [] });
  });
});

describe("layoutGraph", () => {
  it("places generations on separate rows", () => {
    const g = buildGraph(people, marriages, "me", { up: 2, down: 2, verifiedOnly: false });
    const l = layoutGraph(g);
    const y = (id: string) => l.nodes.find((n) => n.id === id)?.y as number;
    expect(y("gf")).toBeLessThan(y("dad"));
    expect(y("dad")).toBeLessThan(y("me"));
    expect(y("me")).toBe(y("wife"));
    expect(y("me")).toBeLessThan(y("grandkid"));
  });
});
