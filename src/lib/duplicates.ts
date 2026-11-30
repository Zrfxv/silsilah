// Pure duplicate-name detection. Callers pass only candidates the actor may view,
// so hidden people never take part in (or block) the check.

export type DuplicateMatch = "match" | "unknown" | "different" | "needs_father";

export interface DuplicateInput {
  fullName: string;
  fatherName?: string | null;
}

export interface DuplicateCandidate {
  id: string;
  fullName: string;
  fatherName: string | null;
}

export type ClassifiedCandidate<T extends DuplicateCandidate = DuplicateCandidate> = T & { match: DuplicateMatch };

/** Trim, lowercase, strip diacritics and punctuation, collapse spaces. */
export function normalizeName(name: string | null | undefined): string {
  return (name ?? "")
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Keeps candidates with the same normalized name and marks how well their father matches. */
export function classifyCandidates<T extends DuplicateCandidate>(
  input: DuplicateInput,
  candidates: T[],
): ClassifiedCandidate<T>[] {
  const name = normalizeName(input.fullName);
  const father = normalizeName(input.fatherName);
  if (!name) return [];
  return candidates
    .filter((c) => normalizeName(c.fullName) === name)
    .map((c) => {
      let match: DuplicateMatch;
      if (!father) match = "needs_father";
      else if (!normalizeName(c.fatherName)) match = "unknown";
      else match = normalizeName(c.fatherName) === father ? "match" : "different";
      return { ...c, match };
    });
}

const ORDER: Record<DuplicateMatch, number> = { match: 0, unknown: 1, needs_father: 2, different: 3 };

export function rankCandidates<T extends { match: DuplicateMatch; fullName: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => ORDER[a.match] - ORDER[b.match] || a.fullName.localeCompare(b.fullName));
}

/** Any candidate that is not known to have a different father blocks creation of a new person. */
export function hasBlockingCandidate(items: { match: DuplicateMatch }[]): boolean {
  return items.some((c) => c.match !== "different");
}
