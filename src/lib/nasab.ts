export type Gender = "L" | "P";

export function computeNasab(
  person: { gender: Gender },
  father: { fullName: string } | null | undefined,
): string {
  const name = father?.fullName?.trim();
  if (!name) return "";
  return `${person.gender === "L" ? "bin" : "binti"} ${name}`;
}
