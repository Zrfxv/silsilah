import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { getActor } from "@/lib/services/common";
import { AssignAdminForm, FamilyForm, MergeForm } from "./forms";

export default async function AdminPage() {
  const actor = await getActor();
  if (actor.role !== "superadmin") notFound();
  const families = await prisma.family.findMany({
    orderBy: { name: "asc" },
    include: { admins: { include: { user: { select: { email: true } } } }, _count: { select: { persons: true } } },
  });
  return (
    <main style={{ maxWidth: 720, margin: "2rem auto", padding: "0 1rem" }}>
      <p><Link href="/">Beranda</Link> | <Link href="/admin/audit">Log audit</Link></p>
      <h1>Administrasi</h1>
      <h2>Keluarga dan admin keluarga</h2>
      <FamilyForm />
      {families.map((f) => (
        <section key={f.id} style={{ margin: "1rem 0", padding: "0.5rem", border: "1px solid #ddd" }}>
          <h3>{f.name} ({f._count.persons} orang)</h3>
          <p>ID: <code>{f.id}</code></p>
          <p>Admin: {f.admins.length ? f.admins.map((a) => a.user.email).join(", ") : "-"}</p>
          <AssignAdminForm familyId={f.id} />
        </section>
      ))}
      {families.length === 0 && <p>Belum ada keluarga.</p>}
      <h2>Gabungkan data duplikat</h2>
      <MergeForm />
    </main>
  );
}
