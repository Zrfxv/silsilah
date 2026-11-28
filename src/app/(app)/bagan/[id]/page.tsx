import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { MAX_GENERATIONS, NODE_H, NODE_W, clampDepth, layoutGraph } from "@/lib/graph";
import { getFamilyGraph } from "@/lib/tree";
import { getActor, loadLinks } from "@/lib/services/common";
import { canViewPerson, kinshipOf } from "@/lib/policy";
import { relatedSelect } from "@/lib/visibility";
import { Avatar } from "@/components/ui/Avatar";
import { Breadcrumb, EmptyState, PageHeader, StatusBadge } from "@/components/ui/primitives";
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
  const { nodes, width, height } = layoutGraph(graph);
  const pos = new Map(nodes.map((n) => [n.id, n]));
  const pad = 20;
  const options = Array.from({ length: MAX_GENERATIONS + 1 }, (_, i) => i);

  const chartW = width + pad * 2;
  const chartH = height + pad * 2;
  const qs = `up=${up}&down=${down}${verifiedOnly ? "&verifiedOnly=true" : ""}`;

  return (
    <div className="stack">
      <Breadcrumb links={[{ href: "/orang", label: "Daftar orang" }, { href: `/orang/${id}`, label: exists.fullName }]} />
      <PageHeader
        title={`Bagan keluarga: ${exists.fullName}`}
        subtitle="Klik kartu untuk memusatkan bagan pada orang tersebut."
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

      <div className="chart-legend" aria-label="Keterangan">
        <span className="legend-item"><span className="legend-swatch" style={{ borderLeftColor: "var(--male)", background: "var(--male-bg)" }} /> Laki-laki</span>
        <span className="legend-item"><span className="legend-swatch" style={{ borderLeftColor: "var(--female)", background: "var(--female-bg)" }} /> Perempuan</span>
        <span className="legend-item"><span className="legend-line" /> Orang tua ke anak</span>
        <span className="legend-item"><span className="legend-line legend-line-spouse" /> Pasangan</span>
      </div>

      {nodes.length === 0 ? (
        <EmptyState title="Bagan kosong">Tidak ada data yang dapat ditampilkan untuk pengaturan ini.</EmptyState>
      ) : (
        <div className="chart-scroll" tabIndex={0} role="region" aria-label="Bagan keluarga, geser untuk melihat selengkapnya">
          <div className="chart-canvas" style={{ width: chartW, height: chartH }}>
            <svg width={chartW} height={chartH} style={{ position: "absolute", inset: 0 }} aria-hidden="true">
              {graph.edges.map((e) => {
                const a = pos.get(e.source);
                const b = pos.get(e.target);
                if (!a || !b) return null;
                if (e.type === "spouse") {
                  return (
                    <line key={e.id} x1={a.x + pad + NODE_W / 2} y1={a.y + pad + NODE_H / 2}
                      x2={b.x + pad + NODE_W / 2} y2={b.y + pad + NODE_H / 2} stroke="#a1304f" strokeWidth={2} strokeDasharray="4 3" />
                  );
                }
                const x1 = a.x + pad + NODE_W / 2;
                const y1 = a.y + pad + NODE_H;
                const x2 = b.x + pad + NODE_W / 2;
                const y2 = b.y + pad;
                const my = (y1 + y2) / 2;
                return <path key={e.id} d={`M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`} fill="none" stroke="#555" strokeWidth={1.5} />;
              })}
            </svg>
            {nodes.map((n) => (
              <Link
                key={n.id}
                href={`/bagan/${n.id}?${qs}`}
                title="Pusatkan bagan pada orang ini"
                aria-current={n.isFocus ? "true" : undefined}
                className={`chart-node ${n.gender === "L" ? "chart-node-male" : "chart-node-female"}${n.isFocus ? " chart-node-focus" : ""}`}
                style={{ left: n.x + pad, top: n.y + pad, width: NODE_W, height: NODE_H }}
              >
                <Avatar id={n.id} name={n.name} photo={n.photo} size="md" />
                <span className="chart-node-text">
                  <span className="chart-node-name">{n.name}</span>
                  <span className="chart-node-nasab">{n.nasab || "\u00a0"}</span>
                  <StatusBadge status={n.status} />
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
