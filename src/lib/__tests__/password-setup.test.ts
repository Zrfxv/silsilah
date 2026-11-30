import { beforeEach, describe, expect, it, vi } from "vitest";

type Token = { id: string; userId: string; tokenHash: string; expiresAt: Date; usedAt: Date | null };

const db = vi.hoisted(() => ({ tokens: [] as any[], users: [] as any[] }));

vi.mock("bcryptjs", () => ({ default: { hash: async (p: string) => `hashed:${p}` } }));
vi.mock("@/lib/mail", () => ({ sendPasswordSetupMail: async () => undefined }));
vi.mock("@/lib/db", () => {
  const match = (t: Token, where: any) =>
    Object.entries(where).every(([k, v]) => (t as any)[k] === v);
  const tokenApi = {
    findUnique: async ({ where }: any) => db.tokens.find((t: Token) => match(t, where)) ?? null,
    updateMany: async ({ where, data }: any) => {
      const hits = db.tokens.filter((t: Token) => match(t, where));
      hits.forEach((t: Token) => Object.assign(t, data));
      return { count: hits.length };
    },
  };
  const tx = {
    passwordToken: tokenApi,
    user: {
      update: async ({ where, data }: any) => Object.assign(db.users.find((u: any) => u.id === where.id), data),
    },
  };
  return { prisma: { passwordToken: tokenApi, $transaction: async (fn: any) => fn(tx) } };
});

import { consumeToken } from "@/lib/password-setup";
import { hashToken } from "@/lib/tokens";

function addToken(raw: string, userId: string, over: Partial<Token> = {}) {
  db.tokens.push({
    id: `id-${raw}`,
    userId,
    tokenHash: hashToken(raw),
    expiresAt: new Date(Date.now() + 3600_000),
    usedAt: null,
    ...over,
  });
}

describe("consumeToken", () => {
  beforeEach(() => {
    db.tokens = [];
    db.users = [{ id: "u1", passwordHash: null }, { id: "u2", passwordHash: null }];
  });

  it("sets the password and marks the token used", async () => {
    addToken("tok-1", "u1");
    expect(await consumeToken("tok-1", "rahasia123")).toBe("valid");
    expect(db.users[0].passwordHash).toBe("hashed:rahasia123");
    expect(db.tokens[0].usedAt).toBeInstanceOf(Date);
  });

  it("invalidates the other unused tokens of the same user", async () => {
    addToken("tok-1", "u1");
    addToken("tok-2", "u1");
    await consumeToken("tok-1", "rahasia123");
    expect(await consumeToken("tok-2", "lain-lagi-99")).toBe("used");
    expect(db.users[0].passwordHash).toBe("hashed:rahasia123");
  });

  it("leaves tokens of other users alone", async () => {
    addToken("tok-1", "u1");
    addToken("tok-9", "u2");
    await consumeToken("tok-1", "rahasia123");
    expect(db.tokens.find((t: Token) => t.userId === "u2")!.usedAt).toBeNull();
  });
});
