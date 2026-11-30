import { describe, expect, it } from "vitest";
import {
  blockingCandidates, buildRelationPayload, childParentRule, duplicatesUrl, fixedFatherName, fixedGenderFor,
  mapRelationError, prerequisiteFor, relationTypeOf, shouldCheckDuplicates, submitBlocked,
  type DuplicateCandidateView,
} from "../relation-form";

const cand = (match: DuplicateCandidateView["match"]): DuplicateCandidateView => ({
  id: "c1", fullName: "Budi", gender: "L", photo: null, status: "verified", canLink: true, birthYear: 1970, fatherName: null, nasab: "Budi", match,
});

describe("relation kinds", () => {
  it("maps kinds to api types and fixed genders", () => {
    expect(relationTypeOf("father")).toBe("parent");
    expect(relationTypeOf("mother")).toBe("parent");
    expect(relationTypeOf("child")).toBe("child");
    expect(fixedGenderFor("father", "P")).toBe("L");
    expect(fixedGenderFor("mother", "L")).toBe("P");
    expect(fixedGenderFor("spouse", "L")).toBe("P");
    expect(fixedGenderFor("spouse", "P")).toBe("L");
    expect(fixedGenderFor("child", "L")).toBeNull();
    expect(fixedGenderFor("sibling", "P")).toBeNull();
  });
});

describe("childParentRule", () => {
  it("hides the select without spouses", () => {
    expect(childParentRule("L", []).show).toBe(false);
  });
  it("defaults when exactly one spouse; required for male anchor only", () => {
    const m = childParentRule("L", [{ id: "w" }]);
    expect(m).toMatchObject({ show: true, required: true, defaultId: "w" });
    const f = childParentRule("P", [{ id: "h" }]);
    expect(f).toMatchObject({ show: true, required: false, defaultId: "h" });
  });
  it("no default with several spouses", () => {
    expect(childParentRule("L", [{ id: "a" }, { id: "b" }]).defaultId).toBe("");
  });
});

describe("fixedFatherName", () => {
  const base = { anchorName: "Ali", anchorGender: "L" as const, anchorFatherName: "Umar", otherParentName: null, otherParentGender: null };
  it("child of a male anchor uses the anchor", () => expect(fixedFatherName("child", base)).toBe("Ali"));
  it("child of a female anchor uses the chosen father", () => {
    expect(fixedFatherName("child", { ...base, anchorGender: "P", otherParentName: "Joko", otherParentGender: "L" })).toBe("Joko");
    expect(fixedFatherName("child", { ...base, anchorGender: "P" })).toBeNull();
  });
  it("sibling uses the anchor father; parents and spouse ask", () => {
    expect(fixedFatherName("sibling", base)).toBe("Umar");
    expect(fixedFatherName("sibling", { ...base, anchorFatherName: null })).toBeNull();
    expect(fixedFatherName("father", base)).toBeNull();
    expect(fixedFatherName("spouse", base)).toBeNull();
  });
});

describe("buildRelationPayload", () => {
  const fields = { fullName: " Siti ", gender: "" as const, birthDate: "1990-01-02", phone: " " };
  it("fixes gender and drops empty fields", () => {
    const p = buildRelationPayload({ kind: "mother", anchorGender: "L", fields, choice: { kind: "none" } });
    expect(p).toEqual({ type: "parent", person: { fullName: "Siti", gender: "P", birthDate: "1990-01-02" } });
  });
  it("sends father name and confirmNew", () => {
    const p = buildRelationPayload({ kind: "sibling", anchorGender: "L", fields: { ...fields, gender: "L" }, fatherName: " Umar ", choice: { kind: "new" } });
    expect(p.fatherName).toBe("Umar");
    expect(p.confirmNew).toBe(true);
    expect(p.person?.gender).toBe("L");
  });
  it("link sends only existingPersonId and the other parent", () => {
    const p = buildRelationPayload({ kind: "child", anchorGender: "P", fields, otherParentId: "h1", choice: { kind: "link", personId: "x" } });
    expect(p).toEqual({ type: "child", otherParentId: "h1", existingPersonId: "x" });
  });
  it("sends the trimmed email only when filled", () => {
    const withMail = buildRelationPayload({ kind: "child", anchorGender: "L", fields: { ...fields, gender: "L", email: " budi@example.com " }, choice: { kind: "none" } });
    expect(withMail.person?.email).toBe("budi@example.com");
    const blank = buildRelationPayload({ kind: "child", anchorGender: "L", fields: { ...fields, gender: "L", email: "  " }, choice: { kind: "none" } });
    expect(blank.person).not.toHaveProperty("email");
  });
  it("link payload never carries an email", () => {
    const p = buildRelationPayload({ kind: "spouse", anchorGender: "L", fields: { ...fields, email: "a@b.co" }, choice: { kind: "link", personId: "x" } });
    expect(p).toEqual({ type: "spouse", existingPersonId: "x" });
  });
  it("otherParentId only for children", () => {
    const p = buildRelationPayload({ kind: "spouse", anchorGender: "L", fields, otherParentId: "h1", choice: { kind: "none" } });
    expect(p.otherParentId).toBeUndefined();
  });
});

describe("errors and duplicates", () => {
  it("maps 409 duplicate bodies", () => {
    const v = mapRelationError(409, { error: "Sudah ada", code: "DUPLICATE_CANDIDATES", candidates: [cand("needs_father")] });
    expect(v.type).toBe("duplicates");
    if (v.type === "duplicates") expect(v.candidates).toHaveLength(1);
  });
  it("maps other errors inline", () => {
    expect(mapRelationError(403, { error: "Tidak boleh" })).toEqual({ type: "error", message: "Tidak boleh" });
    expect(mapRelationError(409, { error: "Siklus" })).toEqual({ type: "error", message: "Siklus" });
    expect(mapRelationError(500, null)).toEqual({ type: "error", message: "Terjadi kesalahan" });
  });
  it("blocks submit until a choice is made", () => {
    expect(submitBlocked([cand("needs_father")], { kind: "none" })).toBe(true);
    expect(submitBlocked([cand("needs_father")], { kind: "new" })).toBe(false);
    expect(submitBlocked([cand("different")], { kind: "none" })).toBe(false);
    expect(blockingCandidates([cand("different"), cand("match")])).toHaveLength(1);
  });
  it("builds the duplicates url", () => {
    expect(duplicatesUrl(" Budi Santoso ", " Umar ", "L")).toBe("/api/persons/duplicates?name=Budi+Santoso&fatherName=Umar&gender=L");
    expect(duplicatesUrl("Budi", null, "")).toBe("/api/persons/duplicates?name=Budi");
    expect(shouldCheckDuplicates(" a ")).toBe(false);
    expect(shouldCheckDuplicates("ab")).toBe(true);
  });
  it("offers prerequisites", () => {
    expect(prerequisiteFor("sibling", "L", "Tambahkan ayah atau ibu terlebih dahulu")?.kind).toBe("father");
    expect(prerequisiteFor("child", "L", "Tambahkan istri terlebih dahulu")?.kind).toBe("spouse");
    expect(prerequisiteFor("child", "P", "Tambahkan istri terlebih dahulu")).toBeNull();
    expect(prerequisiteFor("father", "L", "Ayah sudah ada")).toBeNull();
  });
});
