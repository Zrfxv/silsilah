import { describe, expect, it } from "vitest";
import { classifyCandidates, hasBlockingCandidate, normalizeName, rankCandidates } from "../duplicates";

const c = (id: string, fullName: string, fatherName: string | null) => ({ id, fullName, fatherName });

describe("normalizeName", () => {
  it("ignores case, extra spaces, diacritics and punctuation", () => {
    expect(normalizeName("  Muḥammad   ALI ")).toBe("muhammad ali");
    expect(normalizeName("Siti-Aisyah, S.")).toBe("siti aisyah s");
    expect(normalizeName(null)).toBe("");
  });
});

describe("classifyCandidates", () => {
  const list = [
    c("1", "Ahmad Fauzi", "Hasan"),
    c("2", "ahmad  fauzi", null),
    c("3", "Ahmad Fauzi", "Umar"),
    c("4", "Ahmad Fauzan", "Hasan"),
  ];
  it("keeps only same-name candidates", () => {
    expect(classifyCandidates({ fullName: "Ahmad Fauzi" }, list).map((x) => x.id)).toEqual(["1", "2", "3"]);
  });
  it("needs_father when no father name is given", () => {
    const r = classifyCandidates({ fullName: "Ahmad Fauzi" }, list);
    expect(r.every((x) => x.match === "needs_father")).toBe(true);
    expect(hasBlockingCandidate(r)).toBe(true);
  });
  it("match, unknown and different with a father name", () => {
    const r = classifyCandidates({ fullName: "Ahmad Fauzi", fatherName: " HASAN " }, list);
    expect(Object.fromEntries(r.map((x) => [x.id, x.match]))).toEqual({ "1": "match", "2": "unknown", "3": "different" });
  });
  it("does not block when every candidate has a different father", () => {
    const r = classifyCandidates({ fullName: "Ahmad Fauzi", fatherName: "Zainal" }, [list[0], list[2]]);
    expect(hasBlockingCandidate(r)).toBe(false);
    expect(hasBlockingCandidate([])).toBe(false);
  });
  it("hidden people are simply absent from the input, so they cannot block", () => {
    const visibleOnly = list.filter((x) => x.id !== "1");
    const r = classifyCandidates({ fullName: "Ahmad Fauzi", fatherName: "Hasan" }, visibleOnly);
    expect(r.some((x) => x.match === "match")).toBe(false);
  });
});

describe("rankCandidates", () => {
  it("orders match > unknown > needs_father > different", () => {
    const items = [
      { id: "d", fullName: "A", match: "different" as const },
      { id: "n", fullName: "A", match: "needs_father" as const },
      { id: "u", fullName: "A", match: "unknown" as const },
      { id: "m", fullName: "A", match: "match" as const },
    ];
    expect(rankCandidates(items).map((x) => x.id)).toEqual(["m", "u", "n", "d"]);
  });
});
