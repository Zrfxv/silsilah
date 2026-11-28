import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { computeNasab } from "@/lib/nasab";
import { getActor } from "@/lib/services/common";
import { VerifyButtons } from "../orang/actions";

const statusLabel = { draft: "Draf", pending: "Menunggu verifikasi", verified: "Terverifikasi", rejected: "Ditolak" } as const;

/** Family admin page: people of the families the actor administers, with verification. */
export default async function FamilyAdminPage() {
  const actor = await getActor();
  if (actor.role !== "family_admin") notFound();
  const families = await prisma.family.findMany({
    where: { id: { in: actor.adminFamilyIds } },
    include: { persons: { orderBy: { fullName: "asc" }, include: { father: true } } },
  });
  return (
    <main style={{ maxWidth: 720, margin: "2rem auto", padding: "0 1rem" }}>
      <p><Link href="/">Beranda</Link> | <Link href="/orang/baru">Tambah orang</Link></p>
      <h1>Keluarga yang Anda kelola</h1>
      {families.map((f) => (
        <section key={f.id}>
          <h2>{f.name}</h2>
          <ul>
            {f.persons.map((p) => (
              <li key={p.id}>
                <Link href={`/orang/${p.id}`}>{p.fullName}</Link> {computeNasab(p, p.father)} ({statusLabel[p.status]}){" "}
                <Link href={`/bagan/${p.id}`}>bagan</Link>
                {p.status === "pending" && <> <VerifyButtons personId={p.id} /></>}
              </li>
            ))}
          </ul>
          {f.persons.length === 0 && <p>Belum ada anggota.</p>}
        </section>
      ))}
      {families.length === 0 && <p>Anda belum ditugaskan ke keluarga mana pun.</p>}
    </main>
  );
}
