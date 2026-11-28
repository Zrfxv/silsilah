import { Avatar } from "@/components/ui/Avatar";
import { Card, LinkButton, PageHeader } from "@/components/ui/primitives";
import { getActor } from "@/lib/services/common";
import { listVisiblePersons, verificationQueue } from "@/lib/services/persons";
import { roleLabel } from "@/lib/ui";

export default async function Home() {
  const actor = await getActor();
  const [persons, queue] = await Promise.all([listVisiblePersons(actor), verificationQueue(actor)]);
  const me = actor.personId ? persons.find((p) => p.id === actor.personId) : undefined;
  const verified = persons.filter((p) => p.status === "verified").length;

  return (
    <div className="stack">
      <PageHeader
        title="Beranda"
        subtitle={`Anda masuk sebagai ${roleLabel(actor.role)}.`}
        actions={actor.role !== "member" ? <LinkButton href="/orang/baru">Tambah orang</LinkButton> : undefined}
      />

      <div className="grid-cards">
        <Card>
          <div className="stat">
            <span className="stat-value">{persons.length}</span>
            <span className="stat-label">Orang yang dapat Anda lihat</span>
          </div>
        </Card>
        <Card>
          <div className="stat">
            <span className="stat-value">{verified}</span>
            <span className="stat-label">Data terverifikasi</span>
          </div>
        </Card>
        <Card>
          <div className="stat">
            <span className="stat-value">{queue.length}</span>
            <span className="stat-label">Menunggu verifikasi oleh Anda</span>
          </div>
        </Card>
      </div>

      {me && (
        <Card title="Profil saya">
          <div className="row">
            <Avatar id={me.id} name={me.fullName} photo={me.photo} size="lg" />
            <div>
              <p className="person-name" style={{ margin: 0 }}>{me.fullName}</p>
              <div className="button-row" style={{ marginTop: "0.5rem" }}>
                <LinkButton href={`/orang/${me.id}`} variant="secondary" small>Lihat profil</LinkButton>
                <LinkButton href={`/bagan/${me.id}`} variant="secondary" small>Bagan keluarga saya</LinkButton>
              </div>
            </div>
          </div>
        </Card>
      )}

      <Card title="Aksi cepat">
        <div className="button-row">
          <LinkButton href="/orang" variant="secondary">Daftar orang</LinkButton>
          <LinkButton href="/verifikasi" variant="secondary">Antrean verifikasi</LinkButton>
          {actor.role === "family_admin" && <LinkButton href="/keluarga" variant="secondary">Keluarga saya</LinkButton>}
          {actor.role === "superadmin" && <LinkButton href="/admin" variant="secondary">Administrasi</LinkButton>}
        </div>
      </Card>
    </div>
  );
}
