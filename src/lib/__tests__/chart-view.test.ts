import { describe, expect, it } from "vitest";
import {
  MAX_SCALE, MIN_SCALE, centerOn, clampScale, fitScale, fitTransform, matchIds, panBy, searchNodes, wheelFactor, zoomAt,
} from "../chart-view";

const screen = (t: { x: number; y: number; k: number }, wx: number, wy: number) => ({ x: wx * t.k + t.x, y: wy * t.k + t.y });

describe("chart-view transforms", () => {
  it("clamps scale", () => {
    expect(clampScale(100)).toBe(MAX_SCALE);
    expect(clampScale(0)).toBe(MIN_SCALE);
    expect(clampScale(NaN)).toBe(1);
  });

  it("fits content inside the viewport and centres it", () => {
    const t = fitTransform({ w: 2000, h: 1000 }, { w: 1000, h: 500 }, 0);
    expect(t.k).toBeCloseTo(0.5);
    expect(t.x).toBeCloseTo(0);
    expect(t.y).toBeCloseTo(0);
    const small = fitTransform({ w: 100, h: 100 }, { w: 1000, h: 500 }, 0);
    expect(small.k).toBe(1);
    expect(small.x).toBeCloseTo(450);
    expect(small.y).toBeCloseTo(200);
  });

  it("returns 1 for empty sizes", () => {
    expect(fitScale({ w: 0, h: 0 }, { w: 100, h: 100 })).toBe(1);
  });

  it("centres a world point in the viewport", () => {
    const t = centerOn(300, 200, { w: 800, h: 600 }, 1);
    expect(screen(t, 300, 200)).toEqual({ x: 400, y: 300 });
    const z = centerOn(300, 200, { w: 800, h: 600 }, 2);
    expect(screen(z, 300, 200)).toEqual({ x: 400, y: 300 });
  });

  it("keeps the anchor point fixed when zooming", () => {
    const t = { x: 10, y: 20, k: 1 };
    const z = zoomAt(t, 2, 200, 100);
    expect(z.k).toBe(2);
    // the world point under (200,100) before zoom is still under it after
    const wx = (200 - t.x) / t.k;
    const wy = (100 - t.y) / t.k;
    expect(screen(z, wx, wy).x).toBeCloseTo(200);
    expect(screen(z, wx, wy).y).toBeCloseTo(100);
  });

  it("does not zoom past the limits", () => {
    expect(zoomAt({ x: 0, y: 0, k: MAX_SCALE }, 2, 0, 0).k).toBe(MAX_SCALE);
    expect(zoomAt({ x: 0, y: 0, k: MIN_SCALE }, 0.5, 0, 0).k).toBe(MIN_SCALE);
  });

  it("pans", () => {
    expect(panBy({ x: 1, y: 2, k: 3 }, 4, 5)).toEqual({ x: 5, y: 7, k: 3 });
  });

  it("wheel up zooms in, wheel down zooms out", () => {
    expect(wheelFactor(-100)).toBeGreaterThan(1);
    expect(wheelFactor(100)).toBeLessThan(1);
    expect(wheelFactor(100000)).toBeGreaterThan(0.6);
  });
});

describe("chart search", () => {
  const nodes = [
    { id: "1", name: "Ahmad Fauzi", nasab: "bin Hasan" },
    { id: "2", name: "Siti Aisyah", nasab: "binti Ahmad Fauzi" },
    { id: "3", name: "Zainab", nasab: "binti Umar" },
    { id: "4", name: "Ahmad", nasab: "" },
  ];

  it("matches name case and space insensitively, names before nasab", () => {
    expect(searchNodes(nodes, "  ahmad  ").map((n) => n.id)).toEqual(["1", "4", "2"]);
  });

  it("matches nasab", () => {
    expect(searchNodes(nodes, "umar").map((n) => n.id)).toEqual(["3"]);
  });

  it("returns nothing for empty or unknown queries", () => {
    expect(searchNodes(nodes, "  ")).toEqual([]);
    expect(searchNodes(nodes, "xyz")).toEqual([]);
  });

  it("limits results but matchIds does not", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ id: String(i), name: `Budi ${i}`, nasab: "" }));
    expect(searchNodes(many, "budi")).toHaveLength(8);
    expect(matchIds(many, "budi").size).toBe(20);
  });
});
