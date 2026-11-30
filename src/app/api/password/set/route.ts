import { NextResponse } from "next/server";
import { z } from "zod";
import { consumeToken } from "@/lib/password-setup";
import { hashToken } from "@/lib/tokens";
import { clientIp, rateLimit } from "@/lib/rate-limit";

const bodySchema = z.object({
  token: z.string().min(10),
  password: z.string().min(8, "Kata sandi minimal 8 karakter").max(128),
});

const WINDOW_MS = 15 * 60 * 1000;

function tooMany() {
  return NextResponse.json({ error: "Terlalu banyak percobaan, coba lagi nanti" }, { status: 429 });
}

const messages = {
  expired: "Tautan sudah kedaluwarsa",
  used: "Tautan sudah pernah dipakai",
  invalid: "Tautan tidak valid",
} as const;

export async function POST(req: Request) {
  // Loose per-IP cap. Without TRUST_PROXY every client shares the "direct" key, so it must stay generous.
  if (!rateLimit(`pwset:${clientIp(req)}`, 300, WINDOW_MS)) return tooMany();
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Data tidak valid" }, { status: 400 });
  }
  // Strict cap per token so guessing one link cannot lock out everybody else.
  if (!rateLimit(`pwset:token:${hashToken(parsed.data.token).slice(0, 16)}`, 10, WINDOW_MS)) return tooMany();
  const state = await consumeToken(parsed.data.token, parsed.data.password);
  if (state !== "valid") return NextResponse.json({ error: messages[state] }, { status: 400 });
  return NextResponse.json({ ok: true });
}
