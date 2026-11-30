import Link from "next/link";
import { FamilyChart } from "@/components/chart/FamilyChart";
import { Avatar } from "@/components/ui/Avatar";
import { Card, LinkButton, PageHeader } from "@/components/ui/primitives";
import { buildChartLayout } from "@/lib/chart-data";
import { getWholeFamilyGraph } from "@/lib/tree";
import { getActor } from "@/lib/services/common";
import { listVisiblePersons, verificationQueue } from "@/lib/services/persons";
import { roleLabel } from "@/lib/ui";

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function Home({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const actor = await getActor();
  const all = actor.role === "superadmin" && (Array.isArray(sp.cakupan) ? sp.cakupan[0] : sp.cakupan) === "semua";
  const [persons, queue] = await Promise.all([listVisiblePersons(actor), verificationQueue(actor)]);
  const me = actor.personId ? persons.find((p) => p.id === actor.personId) : undefined;
  const whole = await getWholeFamilyGraph(actor, { scope: all ? "all" : "mine" });
  const layout = await buildChartLayout(actor, whole);
  const noParents = !!me && !me.fatherId && !me.motherId;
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

      <Card title="Bagan keluarga">
        <div className="button-row no-print" style={{ marginBottom: "0.75rem" }}>
          <LinkButton href="/bagan" variant="secondary" small>Buka layar penuh</LinkButton>
          {actor.role === "superadmin" && (
            <Link className="button button-ghost button-sm" href={all ? "/" : "/?cakupan=semua"}>
              {all ? "Hanya keluarga saya" : "Tampilkan semua orang"}
            </Link>
          )}
        </div>
        {layout.nodes.length === 0 ? (
          <p className="popup-hint">
            {actor.personId ? "Belum ada data bagan." : "Akun Anda belum terhubung dengan data orang."}
            {actor.role === "superadmin" && !all ? " Coba tampilkan semua orang." : ""}
          </p>
        ) : (
          <FamilyChart canSetEmail={actor.role !== "member"} layout={layout} actorPersonId={actor.personId} focusId={actor.personId} truncated={whole.truncated} showStartBanner={noParents} height="70vh" />
        )}
      </Card>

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
