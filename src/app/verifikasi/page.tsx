import Link from "next/link";
import { computeNasab } from "@/lib/nasab";
import { verificationQueue } from "@/lib/services/persons";
import { getActor } from "@/lib/services/common";
import { VerifyButtons } from "../orang/actions";

export default async function VerificationQueue() {
  const actor = await getActor();
  const queue = await verificationQueue(actor);
  return (
    <main style={{ maxWidth: 720, margin: "2rem auto", padding: "0 1rem" }}>
      <p><Link href="/">Beranda</Link> | <Link href="/orang">Daftar orang</Link></p>
      <h1>Antrean Verifikasi</h1>
      {queue.length === 0 && <p>Tidak ada data yang menunggu verifikasi.</p>}
      <ul>
        {queue.map((p) => (
          <li key={p.id} style={{ marginBottom: "0.5rem" }}>
            <Link href={`/orang/${p.id}`}>{p.fullName}</Link> {computeNasab(p, p.father)} <VerifyButtons personId={p.id} />
          </li>
        ))}
      </ul>
    </main>
  );
}
