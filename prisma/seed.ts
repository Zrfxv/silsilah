import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const email = process.env.SEED_SUPERADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_SUPERADMIN_PASSWORD;
  const name = process.env.SEED_SUPERADMIN_NAME?.trim() || "Super Admin";
  if (!email || !password) {
    throw new Error("SEED_SUPERADMIN_EMAIL dan SEED_SUPERADMIN_PASSWORD wajib diatur");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(`SEED_SUPERADMIN_EMAIL tidak valid: "${email}"`);
  }
  const reset = process.env.SEED_SUPERADMIN_RESET_PASSWORD === "true";
  const now = new Date();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    if (reset) {
      await prisma.user.update({
        where: { email },
        data: { passwordHash: await bcrypt.hash(password, 12), passwordSetAt: now, emailVerifiedAt: existing.emailVerifiedAt ?? now },
      });
      console.log(`[seed] Kata sandi ${email} diganti (SEED_SUPERADMIN_RESET_PASSWORD=true)`);
    } else {
      console.log(`[seed] ${email} sudah ada (peran: ${existing.role}), dilewati. Kata sandi tidak diubah.`);
    }
    return;
  }
  await prisma.user.create({
    data: {
      email,
      role: "superadmin",
      passwordHash: await bcrypt.hash(password, 12),
      emailVerifiedAt: now,
      passwordSetAt: now,
      person: { create: { fullName: name, gender: "L", status: "verified", verifiedAt: now } },
    },
  });
  console.log(`[seed] Superadmin ${email} dibuat. Login dengan email ini dan SEED_SUPERADMIN_PASSWORD.`);
}

main()
  .catch((e) => {
    console.error("[seed] Gagal:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
