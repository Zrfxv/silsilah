import type { NextAuthConfig } from "next-auth";

// Edge-safe config (no Prisma/bcrypt) shared by middleware and auth.ts
export const authConfig = {
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        const u = user as unknown as { userId: string; personId: string; role: string };
        token.userId = u.userId;
        token.personId = u.personId;
        token.role = u.role;
      }
      return token;
    },
    session({ session, token }) {
      const s = session as unknown as { userId?: unknown; personId?: unknown; role?: unknown };
      s.userId = token.userId;
      s.personId = token.personId;
      s.role = token.role;
      return session;
    },
  },
} satisfies NextAuthConfig;
