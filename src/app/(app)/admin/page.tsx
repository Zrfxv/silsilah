import { notFound } from "next/navigation";
import { Card, EmptyState, LinkButton, PageHeader } from "@/components/ui/primitives";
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
    <div className="container-mid stack" style={{ margin: "0 auto" }}>
      <PageHeader
        title="Administrasi"
        actions={<LinkButton href="/admin/audit" variant="secondary">Log audit</LinkButton>}
      />
      <Card title="Buat keluarga">
        <FamilyForm />
      </Card>
      <h2 className="card-title" style={{ marginBottom: 0 }}>Keluarga dan admin keluarga</h2>
      {families.length === 0 && <EmptyState title="Belum ada keluarga">Buat keluarga pertama di atas.</EmptyState>}
      {families.map((f) => (
        <Card key={f.id} title={`${f.name} (${f._count.persons} orang)`}>
          <dl className="def-list" style={{ marginBottom: "1rem" }}>
            <div><dt>ID keluarga</dt><dd><code>{f.id}</code></dd></div>
            <div><dt>Admin</dt><dd>{f.admins.length ? f.admins.map((a) => a.user.email).join(", ") : "-"}</dd></div>
          </dl>
          <AssignAdminForm familyId={f.id} />
        </Card>
      ))}
      <Card title="Gabungkan data duplikat">
        <p className="muted small" style={{ marginTop: 0 }}>Data duplikat akan dihapus dan tidak dapat dikembalikan.</p>
        <MergeForm />
      </Card>
    </div>
  );
}
