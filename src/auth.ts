import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { authConfig } from "@/auth.config";
import { clearRateLimit, recordFailure } from "@/lib/rate-limit";
import { LOGIN_WINDOW_MS, isLoginLimited, loginKeys } from "@/lib/login-limit";

// Compared against when the account is unknown, so response time does not reveal existence.
const DUMMY_HASH = bcrypt.hashSync("dummy-password", 12);

const credentialsSchema = z.object({ email: z.string().trim().email(), password: z.string().min(1) });

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw, request) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const email = parsed.data.email.trim().toLowerCase();
        const { pairKey, emailKey } = loginKeys(request, email);
        if (isLoginLimited(request, email)) return null;
        const user = await prisma.user.findUnique({ where: { email } });
        const ok = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
        if (!user || !user.passwordHash || !ok) {
          recordFailure(pairKey, LOGIN_WINDOW_MS);
          recordFailure(emailKey, LOGIN_WINDOW_MS);
          return null;
        }
        clearRateLimit(pairKey);
        return { id: user.id, email: user.email, userId: user.id, personId: user.personId, role: user.role };
      },
    }),
  ],
});
