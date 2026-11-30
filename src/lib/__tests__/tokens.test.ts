import { describe, expect, it } from "vitest";
import { TOKEN_TTL_MS, evaluateToken, generateToken, hashToken, tokenExpiry } from "../tokens";

describe("tokens", () => {
  it("generates unique url-safe tokens", () => {
    const a = generateToken();
    const b = generateToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("hashes with sha256 hex, deterministic, differs from token", () => {
    const t = generateToken();
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(t)).toBe(hashToken(t));
    expect(hashToken(t)).not.toBe(t);
  });

  it("expires 48 hours after creation", () => {
    const now = new Date("2025-01-01T00:00:00Z");
    expect(TOKEN_TTL_MS).toBe(48 * 3600 * 1000);
    expect(tokenExpiry(now).toISOString()).toBe("2025-01-03T00:00:00.000Z");
  });

  it("evaluates token state", () => {
    const now = new Date("2025-01-01T00:00:00Z");
    const future = new Date("2025-01-02T00:00:00Z");
    const past = new Date("2024-12-31T00:00:00Z");
    expect(evaluateToken(null, now)).toBe("invalid");
    expect(evaluateToken({ expiresAt: future, usedAt: null }, now)).toBe("valid");
    expect(evaluateToken({ expiresAt: past, usedAt: null }, now)).toBe("expired");
    expect(evaluateToken({ expiresAt: now, usedAt: null }, now)).toBe("expired");
    expect(evaluateToken({ expiresAt: future, usedAt: past }, now)).toBe("used");
  });
});
