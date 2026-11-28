import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/ui/Avatar";
import { Card, EmptyState, LinkButton, PageHeader, StatusBadge } from "@/components/ui/primitives";
import { prisma } from "@/lib/db";
import { computeNasab } from "@/lib/nasab";
import { getActor } from "@/lib/services/common";
import { VerifyButtons } from "../orang/actions";

/** Family admin page: people of the families the actor administers, with verification. */
export default async function FamilyAdminPage() {
  const actor = await getActor();
  if (actor.role !== "family_admin") notFound();
  const families = await prisma.family.findMany({
    where: { id: { in: actor.adminFamilyIds } },
    include: { persons: { orderBy: { fullName: "asc" }, include: { father: true } } },
  });
  return (
    <div className="container-mid stack" style={{ margin: "0 auto" }}>
      <PageHeader
        title="Keluarga yang Anda kelola"
        actions={<LinkButton href="/orang/baru">Tambah orang</LinkButton>}
      />
      {families.length === 0 && (
        <EmptyState title="Belum ada keluarga">Anda belum ditugaskan ke keluarga mana pun.</EmptyState>
      )}
      {families.map((f) => (
        <Card key={f.id} title={`${f.name} (${f.persons.length} orang)`}>
          {f.persons.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>Belum ada anggota.</p>
          ) : (
            <ul className="list">
              {f.persons.map((p) => (
                <li key={p.id} className="list-item">
                  <Link href={`/orang/${p.id}`} className="person-link">
                    <Avatar id={p.id} name={p.fullName} photo={p.photo} />
                    <span>
                      <span className="person-name">{p.fullName}</span>
                      <span className="person-sub">{computeNasab(p, p.father) || "\u00a0"}</span>
                    </span>
                  </Link>
                  <span className="button-row">
                    <StatusBadge status={p.status} />
                    <Link href={`/bagan/${p.id}`}>Bagan</Link>
                    {p.status === "pending" && <VerifyButtons personId={p.id} />}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ))}
    </div>
  );
}
