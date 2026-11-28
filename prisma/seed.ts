import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const email = process.env.SEED_SUPERADMIN_EMAIL?.toLowerCase();
  const password = process.env.SEED_SUPERADMIN_PASSWORD;
  const name = process.env.SEED_SUPERADMIN_NAME ?? "Super Admin";
  if (!email || !password) {
    throw new Error("SEED_SUPERADMIN_EMAIL dan SEED_SUPERADMIN_PASSWORD wajib diatur");
  }
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`Superadmin ${email} sudah ada, dilewati`);
    return;
  }
  const now = new Date();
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
  console.log(`Superadmin ${email} dibuat`);
}

main().finally(() => prisma.$disconnect());
