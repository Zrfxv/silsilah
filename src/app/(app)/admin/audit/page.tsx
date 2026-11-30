import { notFound } from "next/navigation";
import { EmptyState, LinkButton, PageHeader } from "@/components/ui/primitives";
import { prisma } from "@/lib/db";
import { getActor } from "@/lib/services/common";

export default async function AuditPage() {
  const actor = await getActor();
  if (actor.role !== "superadmin") notFound();
  const logs = await prisma.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { user: { select: { email: true } } },
  });
  return (
    <div className="stack">
      <PageHeader
        title="Log Audit"
        subtitle="200 catatan terbaru"
        actions={<LinkButton href="/admin" variant="secondary">Kembali ke administrasi</LinkButton>}
      />
      {logs.length === 0 ? (
        <EmptyState title="Belum ada log">Aktivitas pengguna akan tercatat di sini.</EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Log audit</caption>
            <thead>
              <tr><th scope="col">Waktu</th><th scope="col">Pengguna</th><th scope="col">Aksi</th><th scope="col">Objek</th><th scope="col">Data</th></tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{l.createdAt.toISOString().replace("T", " ").slice(0, 19)}</td>
                  <td>{l.user?.email ?? "-"}</td>
                  <td>{l.action}</td>
                  <td>{l.entityType} {l.entityId ?? ""}</td>
                  <td className="cell-data"><code>{l.data ? JSON.stringify(l.data) : ""}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
