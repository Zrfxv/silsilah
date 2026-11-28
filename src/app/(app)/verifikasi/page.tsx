import Link from "next/link";
import { Avatar } from "@/components/ui/Avatar";
import { Card, EmptyState, PageHeader, StatusBadge } from "@/components/ui/primitives";
import { computeNasab } from "@/lib/nasab";
import { verificationQueue } from "@/lib/services/persons";
import { getActor } from "@/lib/services/common";
import { VerifyButtons } from "../orang/actions";

export default async function VerificationQueue() {
  const actor = await getActor();
  const queue = await verificationQueue(actor);
  return (
    <div className="container-mid stack" style={{ margin: "0 auto" }}>
      <PageHeader title="Antrean Verifikasi" subtitle={`${queue.length} data menunggu`} />
      {queue.length === 0 ? (
        <EmptyState title="Antrean kosong">Tidak ada data yang menunggu verifikasi oleh Anda.</EmptyState>
      ) : (
        <div className="stack">
          {queue.map((p) => (
            <Card key={p.id}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <Link href={`/orang/${p.id}`} className="person-link">
                  <Avatar id={p.id} name={p.fullName} photo={p.photo} size="lg" />
                  <span>
                    <span className="person-name">{p.fullName}</span>
                    <span className="person-sub">{computeNasab(p, p.father) || "\u00a0"}</span>
                    <StatusBadge status={p.status} />
                  </span>
                </Link>
                <VerifyButtons personId={p.id} />
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
