import { describe, expect, it } from "vitest";
import { buildGraph, buildWholeGraph, layoutGraph, type GraphPerson } from "../graph";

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

  it("includes person, spouse, siblings, parents, grandparents, children, grandchildren, child's spouse", () => {
    expect(ids).toEqual(["dad", "gf", "gm", "grandkid", "kid", "kidWife", "me", "mom", "sis", "wife"]);
  });

  it("excludes great-grandparents and great-grandchildren", () => {
    expect(ids).not.toContain("greatKid");
  });

  it("sets levels", () => {
    const lv = Object.fromEntries(g.nodes.map((n) => [n.id, n.level]));
    expect(lv).toMatchObject({ gf: -2, dad: -1, mom: -1, me: 0, sis: 0, wife: 0, kid: 1, kidWife: 1, grandkid: 2 });
  });

  it("has parent and spouse edges", () => {
    expect(g.edges).toContainEqual({ id: "parent:mom:me", type: "parent", source: "mom", target: "me", role: "mother" });
    expect(g.edges).toContainEqual({ id: "spouse:m1", type: "spouse", source: "me", target: "wife", marriageId: "m1", implicit: false });
    expect(g.edges).toContainEqual({ id: "spouse:m2", type: "spouse", source: "kid", target: "kidWife", marriageId: "m2", implicit: false });
    expect(g.edges.find((e) => e.id === "parent:kidWife:grandkid")).toBeTruthy();
    expect(g.edges.every((e) => ids.includes(e.source) && ids.includes(e.target))).toBe(true);
  });

  it("computes nasab", () => {
    expect(g.nodes.find((n) => n.id === "me")?.nasab).toBe("bin dad");
    expect(g.nodes.find((n) => n.id === "grandkid")?.nasab).toBe("binti kid");
  });

  it("respects depth", () => {
    const small = buildGraph(people, marriages, "me", { up: 1, down: 0, verifiedOnly: false });
    expect(small.nodes.map((n) => n.id).sort()).toEqual(["dad", "me", "mom", "sis", "wife"]);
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

  it("keeps the focus person when verifiedOnly and the focus is unverified", () => {
    const mixed = people.map((x) => (x.id === "me" ? { ...x, status: "pending" as const } : x));
    const v = buildGraph(mixed, marriages, "me", { up: 2, down: 2, verifiedOnly: true });
    expect(v.nodes.map((n) => n.id)).toContain("me");
    expect(v.nodes.find((n) => n.id === "me")?.isFocus).toBe(true);
  });

  it("returns empty for unknown focus", () => {
    expect(buildGraph(people, marriages, "zzz", { up: 2, down: 2, verifiedOnly: false })).toEqual({ nodes: [], edges: [] });
  });
});

describe("buildGraph edges", () => {
  const g = buildGraph(people, marriages, "me", { up: 2, down: 2, verifiedOnly: false });

  it("never emits a father to child edge when the mother is present", () => {
    expect(g.edges.find((e) => e.id === "parent:dad:me")).toBeUndefined();
    expect(g.edges.find((e) => e.id === "parent:kid:grandkid")).toBeUndefined();
    const parentEdges = g.edges.filter((e) => e.type === "parent");
    expect(parentEdges.every((e) => e.role === "mother" && !e.fallback)).toBe(true);
  });

  it("falls back to the father when the mother is absent", () => {
    const f = buildGraph([p("a", "L"), p("kid", "P", "a", null)], [], "kid", { up: 1, down: 0, verifiedOnly: false });
    expect(f.edges).toEqual([{ id: "parent:a:kid", type: "parent", source: "a", target: "kid", role: "father", fallback: true }]);
  });

  it("falls back to the father when the mother is filtered out", () => {
    const list = [p("a", "L"), p("b", "P", null, null, "pending"), p("kid", "P", "a", "b")];
    const f = buildGraph(list, [], "kid", { up: 1, down: 0, verifiedOnly: true });
    expect(f.nodes.map((n) => n.id).sort()).toEqual(["a", "kid"]);
    expect(f.edges).toEqual([{ id: "parent:a:kid", type: "parent", source: "a", target: "kid", role: "father", fallback: true }]);
  });

  it("adds an implicit spouse edge when both parents exist without a marriage", () => {
    const list = [p("a", "L"), p("b", "P"), p("kid", "P", "a", "b")];
    const f = buildGraph(list, [], "kid", { up: 1, down: 0, verifiedOnly: false });
    expect(f.edges).toContainEqual({ id: "spouse:implicit:a:b", type: "spouse", source: "a", target: "b", implicit: true });
  });

  it("does not add an implicit edge when a marriage exists", () => {
    // dad+mom, me+wife and kid+kidWife have marriages; gf+gm only share children, so only that couple is implicit.
    expect(g.edges.filter((e) => e.type === "spouse" && e.implicit).map((e) => e.id)).toEqual(["spouse:implicit:gf:gm"]);
  });

  it("uses the same level for spouses and siblings", () => {
    const lv = Object.fromEntries(g.nodes.map((n) => [n.id, n.level]));
    for (const e of g.edges) {
      if (e.type === "spouse") expect(lv[e.source]).toBe(lv[e.target]);
      else expect(lv[e.target]).toBe(lv[e.source] + 1);
    }
  });
});

describe("buildGraph relatives", () => {
  // gf+gm have dad and uncle (older brother of dad). uncle has wife auntW (her father is wFather).
  const list = [
    p("gf", "L"), p("gm", "P"),
    p("uncle", "L", "gf", "gm"), p("dad", "L", "gf", "gm"), p("mom", "P"),
    p("auntW", "P", "wFather", null), p("wFather", "L"),
    p("cousin", "L", "uncle", "auntW"),
    p("me", "L", "dad", "mom"),
  ];
  const ms = [
    { id: "m1", husbandId: "gf", wifeId: "gm" },
    { id: "m2", husbandId: "dad", wifeId: "mom" },
    { id: "m3", husbandId: "uncle", wifeId: "auntW" },
  ];
  const g = buildGraph(list, ms, "me", { up: 2, down: 2, verifiedOnly: false });
  const ids = g.nodes.map((n) => n.id);

  it("shows siblings of ancestors (uncle) with their spouses", () => {
    expect(ids).toContain("uncle");
    expect(ids).toContain("auntW");
    expect(g.nodes.find((n) => n.id === "uncle")?.level).toBe(-1);
    expect(g.nodes.find((n) => n.id === "auntW")?.level).toBe(-1);
  });

  it("does not show descendants of ancestor siblings", () => {
    expect(ids).not.toContain("cousin");
  });

  it("does not expand the parents of a spouse", () => {
    expect(ids).not.toContain("wFather");
  });

  it("shows descendants of the focus siblings", () => {
    const l = [...people, p("nephew", "L", null, "sis")];
    const r = buildGraph(l, marriages, "me", { up: 2, down: 2, verifiedOnly: false });
    expect(r.nodes.map((n) => n.id)).toContain("nephew");
    expect(r.nodes.find((n) => n.id === "nephew")?.level).toBe(1);
  });
});

describe("buildWholeGraph", () => {
  const w = buildWholeGraph(people, marriages, { rootIds: ["me"] });

  it("includes every person and marks the root as focus", () => {
    expect(w.nodes.map((n) => n.id).sort()).toEqual(people.map((x) => x.id).sort());
    expect(w.nodes.filter((n) => n.isFocus).map((n) => n.id)).toEqual(["me"]);
  });

  it("computes levels from the topmost ancestors with spouses aligned", () => {
    const lv = Object.fromEntries(w.nodes.map((n) => [n.id, n.level]));
    expect(lv.gf).toBe(0);
    expect(lv.gm).toBe(0);
    expect(lv.dad).toBe(1);
    expect(lv.mom).toBe(1);
    expect(lv.me).toBe(2);
    expect(lv.greatKid).toBe(5);
    expect(lv.ggf).toBe(0);
  });

  it("restricts nodes to nodeIds but keeps others as nasab sources", () => {
    const r = buildWholeGraph(people, marriages, { nodeIds: ["me", "dad"] });
    expect(r.nodes.map((n) => n.id).sort()).toEqual(["dad", "me"]);
    expect(r.nodes.find((n) => n.id === "me")?.nasab).toBe("bin dad");
  });

  it("filters unverified people but keeps the root", () => {
    const mixed = people.map((x) => (x.id === "kid" || x.id === "me" ? { ...x, status: "pending" as const } : x));
    const r = buildWholeGraph(mixed, marriages, { rootIds: ["me"], verifiedOnly: true });
    const rid = r.nodes.map((n) => n.id);
    expect(rid).toContain("me");
    expect(rid).not.toContain("kid");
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

describe("several Marriage rows for one couple", () => {
  const spouseEdges = (rows: any[]) =>
    buildGraph(people, rows, "me", { up: 2, down: 2, verifiedOnly: false }).edges.filter(
      (e) => e.type === "spouse" && e.source === "me" && e.target === "wife",
    );
  it("emits a single spouse edge", () => {
    const e = spouseEdges([...marriages, { id: "m9", husbandId: "me", wifeId: "wife" }]);
    expect(e).toHaveLength(1);
  });
  it("prefers the married row over an ended one", () => {
    const e = spouseEdges([
      { id: "a", husbandId: "me", wifeId: "wife", status: "married", createdAt: "2020-01-01" },
      { id: "b", husbandId: "me", wifeId: "wife", status: "divorced", createdAt: "2024-01-01" },
    ]);
    expect(e.map((x) => x.marriageId)).toEqual(["a"]);
  });
  it("otherwise takes the latest row", () => {
    const e = spouseEdges([
      { id: "a", husbandId: "me", wifeId: "wife", status: "divorced", startDate: "2010-01-01" },
      { id: "b", husbandId: "me", wifeId: "wife", status: "divorced", startDate: "2015-01-01" },
    ]);
    expect(e.map((x) => x.marriageId)).toEqual(["b"]);
  });
  it("dedupes in the whole graph too", () => {
    const g = buildWholeGraph(people, [...marriages, { id: "m9", husbandId: "me", wifeId: "wife" }], { rootIds: ["me"] });
    expect(g.edges.filter((e) => e.type === "spouse" && e.source === "me" && e.target === "wife")).toHaveLength(1);
  });
});
