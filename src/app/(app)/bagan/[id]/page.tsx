import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { MAX_GENERATIONS, clampDepth } from "@/lib/graph";
import { buildChartLayout } from "@/lib/chart-data";
import { getFamilyGraph } from "@/lib/tree";
import { getActor, loadLinks } from "@/lib/services/common";
import { canViewPerson, kinshipOf } from "@/lib/policy";
import { relatedSelect } from "@/lib/visibility";
import { FamilyChart } from "@/components/chart/FamilyChart";
import { Breadcrumb, PageHeader } from "@/components/ui/primitives";
import { LinkButton } from "@/components/ui/primitives";
import { Button } from "@/components/ui/Button";

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function Bagan({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  const actor = await getActor();
  const up = clampDepth(Number(one(sp.up) ?? 2));
  const down = clampDepth(Number(one(sp.down) ?? 2));
  const verifiedOnly = one(sp.verifiedOnly) === "true";
  const exists = await prisma.person.findUnique({ where: { id }, select: relatedSelect });
  if (!exists) notFound();
  if (!canViewPerson(actor, exists, kinshipOf(actor.personId, id, await loadLinks()))) notFound();

  const graph = await getFamilyGraph(actor, id, up, down, verifiedOnly);
  const layout = await buildChartLayout(actor, graph);
  const options = Array.from({ length: MAX_GENERATIONS + 1 }, (_, i) => i);
  const me = actor.personId ? await prisma.person.findUnique({ where: { id: actor.personId }, select: { fatherId: true, motherId: true } }) : null;
  const startBanner = !!me && !me.fatherId && !me.motherId && layout.nodes.some((n) => n.id === actor.personId);

  return (
    <div className="stack">
      <Breadcrumb links={[{ href: "/orang", label: "Daftar orang" }, { href: `/orang/${id}`, label: exists.fullName }]} />
      <PageHeader
        title={`Bagan keluarga: ${exists.fullName}`}
        subtitle="Klik kartu untuk melihat informasi dan menambah keluarga. Geser dan zoom untuk berpindah."
        actions={<span className="no-print"><LinkButton href={`/orang/${id}`} variant="secondary">Lihat detail</LinkButton></span>}
      />
      <form method="get" className="chart-toolbar no-print">
        <div className="field">
          <label className="field-label" htmlFor="up">Generasi ke atas</label>
          <select id="up" name="up" className="input" defaultValue={up}>{options.map((o) => <option key={o} value={o}>{o}</option>)}</select>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="down">Generasi ke bawah</label>
          <select id="down" name="down" className="input" defaultValue={down}>{options.map((o) => <option key={o} value={o}>{o}</option>)}</select>
        </div>
        <label className="photo-check">
          <input type="checkbox" name="verifiedOnly" value="true" defaultChecked={verifiedOnly} /> Hanya terverifikasi
        </label>
        <Button type="submit">Terapkan</Button>
      </form>

      <FamilyChart canSetEmail={actor.role !== "member"} layout={layout} actorPersonId={actor.personId} focusId={id} showStartBanner={startBanner} height="75vh" />
    </div>
  );
}
