import { beforeEach, describe, expect, it, vi } from "vitest";

const consume = vi.hoisted(() => vi.fn());
vi.mock("next/server", () => ({
  NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 }) },
}));
vi.mock("@/lib/password-setup", () => ({ consumeToken: consume }));

import { POST } from "@/app/api/password/set/route";
import { resetRateLimits } from "@/lib/rate-limit";

function req(token: string) {
  return new Request("http://x/api/password/set", {
    method: "POST",
    body: JSON.stringify({ token, password: "password-baru-1" }),
  });
}

describe("POST /api/password/set rate limiting", () => {
  beforeEach(() => {
    resetRateLimits();
    consume.mockReset();
    consume.mockResolvedValue("invalid");
  });

  it("blocks one token after 10 attempts", async () => {
    for (let i = 0; i < 10; i++) expect(((await POST(req("token-a-aaaaaaaa"))) as any).status).toBe(400);
    expect(((await POST(req("token-a-aaaaaaaa"))) as any).status).toBe(429);
  });

  it("does not let an exhausted token block another token", async () => {
    for (let i = 0; i < 11; i++) await POST(req("token-a-aaaaaaaa"));
    consume.mockResolvedValue("valid");
    const res: any = await POST(req("token-b-bbbbbbbb"));
    expect(res.status).toBe(200);
  });

  it("still applies a loose cap per IP", async () => {
    consume.mockResolvedValue("invalid");
    let last = 0;
    for (let i = 0; i < 301; i++) last = ((await POST(req(`token-${i}-xxxxxxxx`))) as any).status;
    expect(last).toBe(429);
  });
});
