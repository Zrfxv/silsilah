// Pure UI helpers. No React or Prisma here so they can be unit tested.

export type StatusKey = "draft" | "pending" | "verified" | "rejected";

export const STATUS_LABEL: Record<StatusKey, string> = {
  draft: "Draf",
  pending: "Menunggu verifikasi",
  verified: "Terverifikasi",
  rejected: "Ditolak",
};

/** CSS modifier used by the badge, one per status. */
export const STATUS_TONE: Record<StatusKey, string> = {
  draft: "neutral",
  pending: "warning",
  verified: "success",
  rejected: "danger",
};

export function statusLabel(status: string): string {
  return STATUS_LABEL[status as StatusKey] ?? status;
}

export function statusTone(status: string): string {
  return STATUS_TONE[status as StatusKey] ?? "neutral";
}

export const ROLE_LABEL: Record<string, string> = {
  superadmin: "Superadmin",
  family_admin: "Admin keluarga",
  member: "Anggota",
};

export function roleLabel(role: string | null | undefined): string {
  return (role && ROLE_LABEL[role]) || "Anggota";
}

/** Up to two initials from a full name: first and last word. */
export function initials(name: string | null | undefined): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = Array.from(words[0])[0] ?? "";
  const last = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? "") : "";
  return (first + last).toUpperCase();
}

/** Dark enough for white text (contrast at least 4.5:1). */
export const AVATAR_COLORS = ["#1f6f4a", "#2563a8", "#8a4b12", "#7b3f9e", "#a1304f", "#0f6b6b", "#5b6b21", "#475569"];

/** Deterministic color from a seed (usually the person id or name). */
export function avatarColor(seed: string | null | undefined): string {
  const s = seed ?? "";
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export function genderLabel(g: string): string {
  return g === "L" ? "Laki-laki" : "Perempuan";
}

export function formatDate(d: Date | null | undefined): string {
  return d ? d.toISOString().slice(0, 10) : "";
}
