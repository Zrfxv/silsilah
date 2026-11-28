import Link from "next/link";
import { notFound } from "next/navigation";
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
    <main style={{ maxWidth: 960, margin: "2rem auto", padding: "0 1rem" }}>
      <p><Link href="/">Beranda</Link> | <Link href="/admin">Administrasi</Link></p>
      <h1>Log Audit</h1>
      <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
        <thead>
          <tr><th align="left">Waktu</th><th align="left">Pengguna</th><th align="left">Aksi</th><th align="left">Objek</th><th align="left">Data</th></tr>
        </thead>
        <tbody>
          {logs.map((l) => (
            <tr key={l.id} style={{ borderTop: "1px solid #ddd", verticalAlign: "top" }}>
              <td>{l.createdAt.toISOString().replace("T", " ").slice(0, 19)}</td>
              <td>{l.user?.email ?? "-"}</td>
              <td>{l.action}</td>
              <td>{l.entityType} {l.entityId ?? ""}</td>
              <td><code>{l.data ? JSON.stringify(l.data) : ""}</code></td>
            </tr>
          ))}
        </tbody>
      </table>
      {logs.length === 0 && <p>Belum ada log.</p>}
    </main>
  );
}
