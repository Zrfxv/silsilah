import { createHash, randomBytes } from "node:crypto";

export const TOKEN_TTL_MS = 48 * 60 * 60 * 1000;

export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function tokenExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + TOKEN_TTL_MS);
}

export type TokenState = "valid" | "expired" | "used" | "invalid";

export function evaluateToken(
  record: { expiresAt: Date; usedAt: Date | null } | null,
  now: Date = new Date(),
): TokenState {
  if (!record) return "invalid";
  if (record.usedAt) return "used";
  if (record.expiresAt.getTime() <= now.getTime()) return "expired";
  return "valid";
}
