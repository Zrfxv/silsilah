import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { authConfig } from "@/auth.config";
import { clearRateLimit, clientIp, isLimited, recordFailure } from "@/lib/rate-limit";

// Compared against when the account is unknown, so response time does not reveal existence.
const DUMMY_HASH = bcrypt.hashSync("dummy-password", 12);

const credentialsSchema = z.object({ email: z.string().email(), password: z.string().min(1) });

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw, request) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const email = parsed.data.email.toLowerCase();
        // Failures only, keyed on address plus email so a stranger cannot lock out a known account
        // from other addresses. A looser per-email cap still bounds distributed guessing.
        const WINDOW = 15 * 60 * 1000;
        const pairKey = `login:${clientIp(request)}:${email}`;
        const emailKey = `login-email:${email}`;
        if (isLimited(pairKey, 10) || isLimited(emailKey, 100)) return null;
        const user = await prisma.user.findUnique({ where: { email } });
        const ok = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
        if (!user || !user.passwordHash || !ok) {
          recordFailure(pairKey, WINDOW);
          recordFailure(emailKey, WINDOW);
          return null;
        }
        clearRateLimit(pairKey);
        return { id: user.id, email: user.email, userId: user.id, personId: user.personId, role: user.role };
      },
    }),
  ],
});
