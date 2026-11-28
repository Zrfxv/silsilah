import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import { AppShell } from "@/components/layout/AppShell";
import { SubmitButton } from "@/components/ui/Button";
import { prisma } from "@/lib/db";
import { roleLabel } from "@/lib/ui";

async function logout() {
  "use server";
  await signOut({ redirectTo: "/login" });
}

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  if (!session?.userId) redirect("/login");
  const userId = String(session.userId);
  // Role comes from the DB so promotions apply without re-login (same as getActor).
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: true, personId: true, person: { select: { fullName: true, photo: true } } },
  });
  if (!user) redirect("/login");

  const links = [
    { href: "/", label: "Beranda" },
    { href: "/orang", label: "Orang" },
    ...(user.personId ? [{ href: `/bagan/${user.personId}`, label: "Bagan saya" }] : []),
    { href: "/verifikasi", label: "Verifikasi" },
    ...(user.role === "family_admin" ? [{ href: "/keluarga", label: "Keluarga" }] : []),
    ...(user.role === "superadmin" ? [{ href: "/admin", label: "Admin" }] : []),
  ];

  return (
    <AppShell
      links={links}
      user={{
        id: user.personId ?? user.id,
        name: user.person?.fullName ?? user.email,
        photo: user.person?.photo ?? null,
        roleLabel: roleLabel(user.role),
      }}
      logout={
        <form action={logout}>
          <SubmitButton variant="secondary" small>Keluar</SubmitButton>
        </form>
      }
    >
      {children}
    </AppShell>
  );
}
