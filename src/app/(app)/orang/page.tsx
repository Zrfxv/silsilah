import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState, LinkButton, PageHeader, StatusBadge } from "@/components/ui/primitives";
import { computeNasab } from "@/lib/nasab";
import { getActor } from "@/lib/services/common";
import { listVisiblePersons } from "@/lib/services/persons";
import { genderLabel } from "@/lib/ui";

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function PersonList({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const raw = Array.isArray(sp.q) ? sp.q[0] : sp.q;
  const q = (raw ?? "").trim();
  const actor = await getActor();
  const all = await listVisiblePersons(actor);
  const persons = q ? all.filter((p) => p.fullName.toLowerCase().includes(q.toLowerCase())) : all;
  const canAdd = actor.role !== "member";

  return (
    <div className="stack">
      <PageHeader
        title="Daftar Orang"
        subtitle={`${all.length} orang`}
        actions={canAdd ? <LinkButton href="/orang/baru">Tambah orang</LinkButton> : undefined}
      />
      <form method="get" role="search" className="inline-form search no-print">
        <label className="sr-only" htmlFor="q">Cari nama</label>
        <input id="q" name="q" type="search" className="input" placeholder="Cari nama..." defaultValue={q} />
        <button type="submit" className="button button-secondary">Cari</button>
      </form>

      {persons.length === 0 ? (
        <EmptyState
          title={q ? "Tidak ada hasil" : "Belum ada data"}
          action={!q && canAdd ? <LinkButton href="/orang/baru">Tambah orang pertama</LinkButton> : undefined}
        >
          {q ? `Tidak ada nama yang cocok dengan "${q}".` : "Data orang yang dapat Anda lihat akan muncul di sini."}
        </EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Daftar orang</caption>
            <thead>
              <tr><th scope="col">Nama</th><th scope="col">Jenis kelamin</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Bagan</span></th></tr>
            </thead>
            <tbody>
              {persons.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/orang/${p.id}`} className="person-link">
                      <Avatar id={p.id} name={p.fullName} photo={p.photo} />
                      <span>
                        <span className="person-name">{p.fullName}</span>
                        <span className="person-sub">{computeNasab(p, p.father) || "\u00a0"}</span>
                      </span>
                    </Link>
                  </td>
                  <td>{genderLabel(p.gender)}</td>
                  <td><StatusBadge status={p.status} /></td>
                  <td><Link href={`/bagan/${p.id}`}>Bagan</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
