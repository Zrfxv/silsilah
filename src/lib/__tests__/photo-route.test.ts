import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ save: vi.fn(async () => ({ ok: true })) }));
vi.mock("next/server", () => ({ NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 }) } }));
vi.mock("@/lib/services/common", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/common")>()),
  getActor: async () => ({ userId: "u1" }),
}));
vi.mock("@/lib/services/photos", () => ({
  readPersonPhoto: vi.fn(),
  removePersonPhoto: vi.fn(),
  savePersonPhoto: mocks.save,
}));
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/db", () => ({ prisma: {} }));

import { POST } from "@/app/api/persons/[id]/photo/route";

const ctx = { params: Promise.resolve({ id: "p1" }) };

describe("POST /api/persons/[id]/photo", () => {
  it("answers 413 for a chunked body over the limit without content-length", async () => {
    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        if (sent++ >= 7) return c.close();
        c.enqueue(chunk);
      },
    });
    const req = new Request("http://x/api/persons/p1/photo", {
      method: "POST",
      body: stream,
      headers: { "content-type": "multipart/form-data; boundary=x" },
      duplex: "half",
    } as RequestInit);
    const res: any = await POST(req, ctx);
    expect(res.status).toBe(413);
  });

  it("answers 400 when the photo field is missing", async () => {
    const form = new FormData();
    form.set("other", "x");
    const res: any = await POST(new Request("http://x/p", { method: "POST", body: form }), ctx);
    expect(res.status).toBe(400);
  });

  it("rebuilds the multipart body and passes the file on", async () => {
    const form = new FormData();
    form.set("photo", new File([new Uint8Array([1, 2, 3])], "a.png", { type: "image/png" }));
    const res: any = await POST(new Request("http://x/p", { method: "POST", body: form }), ctx);
    expect(res.status).toBe(201);
    expect(mocks.save).toHaveBeenCalledWith({ userId: "u1" }, "p1", { bytes: new Uint8Array([1, 2, 3]), mime: "image/png" });
  });
});
