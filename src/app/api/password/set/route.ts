import { NextResponse } from "next/server";
import { z } from "zod";
import { consumeToken } from "@/lib/password-setup";
import { clientIp, rateLimit } from "@/lib/rate-limit";

const bodySchema = z.object({
  token: z.string().min(10),
  password: z.string().min(8, "Kata sandi minimal 8 karakter").max(128),
});

const messages = {
  expired: "Tautan sudah kedaluwarsa",
  used: "Tautan sudah pernah dipakai",
  invalid: "Tautan tidak valid",
} as const;

export async function POST(req: Request) {
  if (!rateLimit(`pwset:${clientIp(req)}`, 20, 15 * 60 * 1000)) {
    return NextResponse.json({ error: "Terlalu banyak percobaan, coba lagi nanti" }, { status: 429 });
  }
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Data tidak valid" }, { status: 400 });
  }
  const state = await consumeToken(parsed.data.token, parsed.data.password);
  if (state !== "valid") return NextResponse.json({ error: messages[state] }, { status: 400 });
  return NextResponse.json({ ok: true });
}
