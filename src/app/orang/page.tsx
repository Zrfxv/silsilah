import Link from "next/link";
import { prisma } from "@/lib/db";
import { computeNasab } from "@/lib/nasab";
import { getActor } from "@/lib/services/common";

const statusLabel = { draft: "Draf", pending: "Menunggu verifikasi", verified: "Terverifikasi", rejected: "Ditolak" } as const;

export default async function PersonList() {
  const actor = await getActor();
  const persons = await prisma.person.findMany({ orderBy: { fullName: "asc" }, include: { father: true } });
  return (
    <main style={{ maxWidth: 720, margin: "2rem auto", padding: "0 1rem" }}>
      <p><Link href="/">Beranda</Link> | <Link href="/verifikasi">Verifikasi</Link></p>
      <h1>Daftar Orang</h1>
      {actor.role !== "member" && <p><Link href="/orang/baru">Tambah orang</Link></p>}
      <ul>
        {persons.map((p) => (
          <li key={p.id}>
            <Link href={`/orang/${p.id}`}>{p.fullName}</Link>
            {computeNasab(p, p.father) && ` ${computeNasab(p, p.father)}`} ({statusLabel[p.status]})
          </li>
        ))}
      </ul>
      {persons.length === 0 && <p>Belum ada data.</p>}
    </main>
  );
}
