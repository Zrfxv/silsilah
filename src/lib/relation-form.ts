// Pure helpers for the add-from-chart relation form: which fields a kind needs, the request
// payload, and how server answers map to UI states. No React, no fetch.

export type AddKind = "father" | "mother" | "spouse" | "child" | "sibling";
export type Gender = "L" | "P";
export type RelationApiType = "parent" | "sibling" | "child" | "spouse";

export interface DuplicateCandidateView {
  id: string;
  fullName: string;
  gender: Gender;
  photo: string | null;
  status: string;
  /** Whether the server would let the actor link this person (same policy as the add endpoint). */
  canLink: boolean;
  birthYear: number | null;
  fatherName: string | null;
  nasab: string;
  match: "match" | "unknown" | "different" | "needs_father";
}

export const KIND_LABEL: Record<AddKind, string> = {
  father: "ayah", mother: "ibu", spouse: "pasangan", child: "anak", sibling: "saudara",
};

export function relationTypeOf(kind: AddKind): RelationApiType {
  return kind === "father" || kind === "mother" ? "parent" : kind;
}

/** Gender the relation fixes for the new person, or null when the user chooses. */
export function fixedGenderFor(kind: AddKind, anchorGender: Gender): Gender | null {
  if (kind === "father") return "L";
  if (kind === "mother") return "P";
  if (kind === "spouse") return anchorGender === "L" ? "P" : "L";
  return null;
}

export interface ChildParentRule {
  /** Whether the "Ibu/Ayah satunya" select is shown. */
  show: boolean;
  required: boolean;
  label: string;
  /** Preselected spouse id. */
  defaultId: string;
}

/** Rule for the other parent of a new child, from the anchor's gender and spouses. */
export function childParentRule(anchorGender: Gender, spouses: { id: string }[]): ChildParentRule {
  const label = anchorGender === "L" ? "Ibu (istri)" : "Ayah (suami)";
  if (spouses.length === 0) return { show: false, required: false, label, defaultId: "" };
  return {
    show: true,
    required: anchorGender === "L",
    label,
    defaultId: spouses.length === 1 ? spouses[0].id : "",
  };
}

export interface FatherContext {
  anchorName: string;
  anchorGender: Gender;
  anchorFatherName: string | null;
  /** Name of the chosen other parent (child flow). */
  otherParentName: string | null;
  otherParentGender: Gender | null;
}

/**
 * Father name the relation itself fixes for the new person, or null when the user must be asked.
 * child under a male anchor: the anchor; child with a chosen father: that father;
 * sibling: the anchor's father. The server derives the same value.
 */
export function fixedFatherName(kind: AddKind, ctx: FatherContext): string | null {
  if (kind === "child") {
    if (ctx.anchorGender === "L") return ctx.anchorName || null;
    if (ctx.otherParentGender === "L") return ctx.otherParentName || null;
    return null;
  }
  if (kind === "sibling") return ctx.anchorFatherName || null;
  return null;
}

export interface FormFields {
  fullName: string;
  gender: Gender | "";
  birthDate?: string;
  deathDate?: string;
  phone?: string;
  notes?: string;
  email?: string;
}

export type DuplicateChoice =
  | { kind: "none" }
  | { kind: "link"; personId: string }
  | { kind: "new" };

export interface PayloadInput {
  kind: AddKind;
  anchorGender: Gender;
  fields: FormFields;
  otherParentId?: string | null;
  fatherName?: string | null;
  choice: DuplicateChoice;
}

export interface RelationPayload {
  type: RelationApiType;
  person?: Record<string, string>;
  otherParentId?: string;
  existingPersonId?: string;
  confirmNew?: boolean;
  fatherName?: string;
}

/** Builds the POST /api/persons/[id]/relations body. Empty optional fields are dropped. */
export function buildRelationPayload(input: PayloadInput): RelationPayload {
  const payload: RelationPayload = { type: relationTypeOf(input.kind) };
  if (input.otherParentId && input.kind === "child") payload.otherParentId = input.otherParentId;
  if (input.choice.kind === "link") {
    payload.existingPersonId = input.choice.personId;
    return payload;
  }
  const f = input.fields;
  const person: Record<string, string> = { fullName: f.fullName.trim() };
  const gender = fixedGenderFor(input.kind, input.anchorGender) ?? f.gender;
  if (gender) person.gender = gender;
  for (const k of ["birthDate", "deathDate", "phone", "notes", "email"] as const) {
    const v = f[k]?.trim();
    if (v) person[k] = v;
  }
  payload.person = person;
  const father = input.fatherName?.trim();
  if (father) payload.fatherName = father;
  if (input.choice.kind === "new") payload.confirmNew = true;
  return payload;
}

export type ErrorView =
  | { type: "duplicates"; message: string; candidates: DuplicateCandidateView[] }
  | { type: "error"; message: string };

/** Maps a failed response (status and parsed JSON body) to what the form shows. */
export function mapRelationError(status: number, body: unknown): ErrorView {
  const b = (body && typeof body === "object" ? body : {}) as { error?: unknown; code?: unknown; candidates?: unknown };
  const message = typeof b.error === "string" && b.error ? b.error : "Terjadi kesalahan";
  if (status === 409 && b.code === "DUPLICATE_CANDIDATES") {
    return { type: "duplicates", message, candidates: Array.isArray(b.candidates) ? (b.candidates as DuplicateCandidateView[]) : [] };
  }
  return { type: "error", message };
}

/** The form may ask for a father's name when a blocking candidate exists. */
export function blockingCandidates(list: DuplicateCandidateView[]): DuplicateCandidateView[] {
  return list.filter((c) => c.match !== "different");
}

export function duplicatesUrl(name: string, fatherName: string | null | undefined, gender: Gender | "" | null): string {
  const p = new URLSearchParams({ name: name.trim() });
  if (fatherName && fatherName.trim()) p.set("fatherName", fatherName.trim());
  if (gender) p.set("gender", gender);
  return `/api/persons/duplicates?${p.toString()}`;
}

/** Whether a typed name is long enough to be worth a duplicate lookup. */
export function shouldCheckDuplicates(name: string): boolean {
  return name.trim().length >= 2;
}

/** Submit stays blocked while blocking candidates exist and no choice was made. */
export function submitBlocked(candidates: DuplicateCandidateView[], choice: DuplicateChoice): boolean {
  return blockingCandidates(candidates).length > 0 && choice.kind === "none";
}

/** Prerequisite action to offer when an add is blocked, derived from the reason text. */
export function prerequisiteFor(kind: AddKind, anchorGender: Gender, reason: string | undefined): { kind: AddKind; label: string } | null {
  if (!reason) return null;
  if (kind === "sibling" && reason.includes("ayah atau ibu")) return { kind: "father", label: "Tambah ayah dulu" };
  if (kind === "child" && anchorGender === "L" && reason.includes("istri")) return { kind: "spouse", label: "Tambah istri dulu" };
  return null;
}
