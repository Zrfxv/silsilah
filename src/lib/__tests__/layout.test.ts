import { describe, expect, it } from "vitest";
import { GAP_Y, NODE_H, NODE_W, buildGraph, buildWholeGraph, layoutGraph, type FamilyGraph, type GraphMarriage, type GraphPerson } from "../graph";

const p = (id: string, gender: "L" | "P", fatherId: string | null = null, motherId: string | null = null): GraphPerson => ({
  id, fullName: id, gender, fatherId, motherId, status: "verified",
});

interface Fixture {
  name: string;
  people: GraphPerson[];
  marriages: GraphMarriage[];
}

const family: Fixture = {
  name: "three generations with siblings",
  people: [
    p("gf", "L"), p("gm", "P"),
    p("dad", "L", "gf", "gm"), p("uncle", "L", "gf", "gm"), p("aunt", "P", "gf", "gm"),
    p("mom", "P"), p("uncleW", "P"),
    p("me", "L", "dad", "mom"), p("sis", "P", "dad", "mom"), p("bro", "L", "dad", "mom"),
    p("cousin1", "L", "uncle", "uncleW"), p("cousin2", "P", "uncle", "uncleW"),
    p("wife", "P"), p("kid1", "L", "me", "wife"), p("kid2", "P", "me", "wife"), p("kid3", "L", "me", "wife"),
  ],
  marriages: [
    { id: "m1", husbandId: "gf", wifeId: "gm" },
    { id: "m2", husbandId: "dad", wifeId: "mom" },
    { id: "m3", husbandId: "uncle", wifeId: "uncleW" },
    { id: "m4", husbandId: "me", wifeId: "wife" },
  ],
};

const polygamy: Fixture = {
  name: "husband with two wives",
  people: [
    p("h", "L"), p("w1", "P"), p("w2", "P"),
    p("a1", "L", "h", "w1"), p("a2", "P", "h", "w1"),
    p("b1", "L", "h", "w2"), p("b2", "L", "h", "w2"), p("b3", "P", "h", "w2"),
  ],
  marriages: [
    { id: "m1", husbandId: "h", wifeId: "w1" },
    { id: "m2", husbandId: "h", wifeId: "w2" },
  ],
};

const wideCousins: Fixture = {
  name: "many cousins with spouses and implicit couple",
  people: [
    p("r", "L"), p("rw", "P"),
    ...["a", "b", "c"].flatMap((k) => [p(k, "L", "r", "rw"), p(`${k}W`, "P")]),
    ...["a", "b", "c"].flatMap((k) => [1, 2, 3, 4].map((i) => p(`${k}${i}`, i % 2 ? "L" : "P", k, `${k}W`))),
  ],
  marriages: [{ id: "m0", husbandId: "r", wifeId: "rw" }],
};

const fixtures = [family, polygamy, wideCousins];

function graphsOf(f: Fixture): { label: string; g: FamilyGraph }[] {
  const out = [{ label: `${f.name} (whole)`, g: buildWholeGraph(f.people, f.marriages) }];
  for (const person of [f.people[0], f.people[Math.floor(f.people.length / 2)], f.people[f.people.length - 1]]) {
    out.push({ label: `${f.name} (focus ${person.id})`, g: buildGraph(f.people, f.marriages, person.id, { up: 3, down: 3, verifiedOnly: false }) });
  }
  return out;
}

describe("layoutGraph invariants", () => {
  for (const f of fixtures) {
    for (const { label, g } of graphsOf(f)) {
      describe(label, () => {
        const l = layoutGraph(g);
        const pos = new Map(l.nodes.map((n) => [n.id, n]));

        it("keeps every node and positions it inside the canvas", () => {
          expect(l.nodes.map((n) => n.id).sort()).toEqual(g.nodes.map((n) => n.id).sort());
          for (const n of l.nodes) {
            expect(n.x).toBeGreaterThanOrEqual(0);
            expect(n.x + NODE_W).toBeLessThanOrEqual(l.width);
            expect(n.y + NODE_H).toBeLessThanOrEqual(l.height);
          }
        });

        it("never overlaps cards within a row", () => {
          const rows = new Map<number, typeof l.nodes>();
          for (const n of l.nodes) rows.set(n.y, [...(rows.get(n.y) ?? []), n]);
          for (const row of rows.values()) {
            const s = [...row].sort((a, b) => a.x - b.x);
            for (let i = 1; i < s.length; i++) expect(s[i].x).toBeGreaterThanOrEqual(s[i - 1].x + NODE_W);
          }
        });

        it("places parents on a row above their children", () => {
          for (const e of g.edges) if (e.type === "parent") expect(pos.get(e.source)!.y).toBeLessThan(pos.get(e.target)!.y);
        });

        it("puts spouses on one row with a link between adjacent cards", () => {
          for (const e of g.edges) {
            if (e.type !== "spouse") continue;
            const a = pos.get(e.source)!;
            const b = pos.get(e.target)!;
            expect(a.y).toBe(b.y);
            const link = l.marriageLinks.find((m) => m.id === e.id)!;
            expect(link.y1).toBe(a.y + NODE_H / 2);
            expect(link.x2).toBeGreaterThan(link.x1);
            const between = l.nodes.filter((n) => n.y === a.y && n.x > link.x1 - 1 && n.x + NODE_W < link.x2 + 1);
            expect(between).toEqual([]);
          }
        });

        it("centres each mother's children under her card", () => {
          const byMother = new Map<string, string[]>();
          for (const e of g.edges) if (e.type === "parent") byMother.set(e.source, [...(byMother.get(e.source) ?? []), e.target]);
          for (const [mid, kids] of byMother) {
            const xs = kids.map((k) => pos.get(k)!.x + NODE_W / 2);
            const mid2 = (Math.min(...xs) + Math.max(...xs)) / 2;
            expect(Math.abs(mid2 - (pos.get(mid)!.x + NODE_W / 2))).toBeLessThan(1e-6);
          }
        });

        it("emits child links from the mother only, and marriage links for spouses only", () => {
          expect(l.childLinks.map((c) => c.id).sort()).toEqual(g.edges.filter((e) => e.type === "parent").map((e) => e.id).sort());
          expect(l.marriageLinks.map((m) => m.id).sort()).toEqual(g.edges.filter((e) => e.type === "spouse").map((e) => e.id).sort());
          for (const c of l.childLinks) {
            const parent = pos.get(c.parentId)!;
            const child = pos.get(c.childId)!;
            expect(c.points[0]).toEqual({ x: parent.x + NODE_W / 2, y: parent.y + NODE_H });
            expect(c.points[c.points.length - 1]).toEqual({ x: child.x + NODE_W / 2, y: child.y });
            expect(c.busY).toBe(parent.y + NODE_H + GAP_Y / 2);
            expect(c.path.startsWith("M")).toBe(true);
          }
        });

        it("is deterministic", () => {
          expect(layoutGraph(g)).toEqual(l);
        });
      });
    }
  }

  it("places a husband between his wives with each wife's children under her", () => {
    const l = layoutGraph(buildWholeGraph(polygamy.people, polygamy.marriages));
    const x = (id: string) => l.nodes.find((n) => n.id === id)!.x;
    const [lo, hi] = [Math.min(x("w1"), x("w2")), Math.max(x("w1"), x("w2"))];
    expect(x("h")).toBeGreaterThan(lo);
    expect(x("h")).toBeLessThan(hi);
    expect(l.marriageLinks).toHaveLength(2);
    const centre = (id: string) => x(id) + NODE_W / 2;
    expect(Math.abs((centre("a1") + centre("a2")) / 2 - centre("w1"))).toBeLessThan(1e-6);
    expect(Math.abs((centre("b1") + centre("b3")) / 2 - centre("w2"))).toBeLessThan(1e-6);
    // No child hangs from the husband.
    expect(l.childLinks.every((c) => c.parentId !== "h")).toBe(true);
  });

  it("lays out several roots side by side", () => {
    const g = buildWholeGraph([p("a", "L"), p("b", "P"), p("c", "L")], []);
    const l = layoutGraph(g);
    expect(l.nodes).toHaveLength(3);
    expect(new Set(l.nodes.map((n) => n.x)).size).toBe(3);
  });

  it("handles empty and cyclic data", () => {
    expect(layoutGraph({ nodes: [], edges: [] })).toMatchObject({ nodes: [], width: 0, height: 0 });
    const cyc = buildWholeGraph([p("a", "L", "b", null), p("b", "L", "a", null)], []);
    expect(layoutGraph(cyc).nodes).toHaveLength(2);
  });
});
