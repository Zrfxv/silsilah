import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { evaluateToken, generateToken, hashToken, tokenExpiry, type TokenState } from "@/lib/tokens";
import { sendPasswordSetupMail } from "@/lib/mail";

export async function createPasswordToken(userId: string): Promise<string> {
  const token = generateToken();
  await prisma.passwordToken.create({
    data: { userId, tokenHash: hashToken(token), expiresAt: tokenExpiry() },
  });
  return token;
}

export async function sendPasswordSetup(userId: string): Promise<void> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { person: true },
  });
  const token = await createPasswordToken(user.id);
  await sendPasswordSetupMail(user.email, user.person.fullName, token);
}

export async function checkToken(token: string): Promise<TokenState> {
  const record = await prisma.passwordToken.findUnique({ where: { tokenHash: hashToken(token) } });
  return evaluateToken(record);
}

export async function consumeToken(token: string, password: string): Promise<TokenState> {
  const tokenHash = hashToken(token);
  const record = await prisma.passwordToken.findUnique({ where: { tokenHash } });
  const state = evaluateToken(record);
  if (state !== "valid" || !record) return state;
  const passwordHash = await bcrypt.hash(password, 12);
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    // single use: only the first request that flips usedAt wins
    const claimed = await tx.passwordToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: now },
    });
    if (claimed.count !== 1) throw new Error("TOKEN_USED");
    await tx.user.update({
      where: { id: record.userId },
      data: { passwordHash, passwordSetAt: now, emailVerifiedAt: now },
    });
    // a resent link must not stay usable once the password is set
    await tx.passwordToken.updateMany({
      where: { userId: record.userId, usedAt: null },
      data: { usedAt: now },
    });
  }).catch((e: unknown) => {
    if (e instanceof Error && e.message === "TOKEN_USED") return;
    throw e;
  });
  return "valid";
}
