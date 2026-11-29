import { describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/auth", () => ({ auth: async () => (session.userId ? { userId: session.userId } : null) }));
vi.mock("next/server", () => ({ NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 }) } }));
vi.mock("@/lib/db", () => ({
  prisma: {
    user: { findUnique: async () => null },
    person: { findMany: async () => [] },
  },
}));

import { GET } from "@/app/api/persons/duplicates/route";

describe("GET /api/persons/duplicates", () => {
  it("answers 401 without a session", async () => {
    const res: any = await GET(new Request("http://x/api/persons/duplicates?name=Budi"));
    expect(res.status).toBe(401);
  });

  it("answers 401 when the user no longer exists", async () => {
    session.userId = "gone";
    const res: any = await GET(new Request("http://x/api/persons/duplicates?name=Budi"));
    expect(res.status).toBe(401);
  });
});
