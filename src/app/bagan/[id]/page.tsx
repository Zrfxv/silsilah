import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { MAX_GENERATIONS, NODE_H, NODE_W, clampDepth, layoutGraph } from "@/lib/graph";
import { getFamilyGraph } from "@/lib/tree";
import { getActor, loadLinks } from "@/lib/services/common";
import { canViewPerson, kinshipOf } from "@/lib/policy";
import { relatedSelect } from "@/lib/visibility";

const statusLabel = { draft: "Draf", pending: "Menunggu", verified: "Terverifikasi", rejected: "Ditolak" } as const;
const statusColor = { draft: "#888", pending: "#b8860b", verified: "#2e7d32", rejected: "#c62828" } as const;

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

  return (
    <main style={{ margin: "2rem auto", padding: "0 1rem", maxWidth: width + pad * 2 + 32, minWidth: 640 }}>
      <p><Link href="/">Beranda</Link> | <Link href={`/orang/${id}`}>Detail {exists.fullName}</Link></p>
      <h1>Bagan keluarga: {exists.fullName}</h1>
      <form method="get" style={{ display: "flex", gap: "1rem", flexWrap: "wrap", marginBottom: "1rem" }}>
        <label>
          Generasi ke atas{" "}
          <select name="up" defaultValue={up}>{options.map((o) => <option key={o} value={o}>{o}</option>)}</select>
        </label>
        <label>
          Generasi ke bawah{" "}
          <select name="down" defaultValue={down}>{options.map((o) => <option key={o} value={o}>{o}</option>)}</select>
        </label>
        <label>
          <input type="checkbox" name="verifiedOnly" value="true" defaultChecked={verifiedOnly} /> Hanya terverifikasi
        </label>
        <button type="submit">Terapkan</button>
      </form>
      <div style={{ overflow: "auto", border: "1px solid #ddd" }}>
        <div style={{ position: "relative", width: width + pad * 2, height: height + pad * 2 }}>
          <svg width={width + pad * 2} height={height + pad * 2} style={{ position: "absolute", inset: 0 }}>
            {graph.edges.map((e) => {
              const a = pos.get(e.source);
              const b = pos.get(e.target);
              if (!a || !b) return null;
              if (e.type === "spouse") {
                return (
                  <line key={e.id} x1={a.x + pad + NODE_W / 2} y1={a.y + pad + NODE_H / 2}
                    x2={b.x + pad + NODE_W / 2} y2={b.y + pad + NODE_H / 2} stroke="#d81b60" strokeWidth={2} strokeDasharray="4 3" />
                );
              }
              const x1 = a.x + pad + NODE_W / 2;
              const y1 = a.y + pad + NODE_H;
              const x2 = b.x + pad + NODE_W / 2;
              const y2 = b.y + pad;
              const my = (y1 + y2) / 2;
              return <path key={e.id} d={`M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`} fill="none" stroke="#555" />;
            })}
          </svg>
          {nodes.map((n) => (
            <Link
              key={n.id}
              href={`/bagan/${n.id}?up=${up}&down=${down}${verifiedOnly ? "&verifiedOnly=true" : ""}`}
              title="Pusatkan bagan pada orang ini"
              style={{
                position: "absolute", left: n.x + pad, top: n.y + pad, width: NODE_W, height: NODE_H, boxSizing: "border-box",
                padding: 6, borderRadius: 6, textDecoration: "none", color: "inherit", overflow: "hidden",
                border: n.isFocus ? "3px solid #1565c0" : "1px solid #999",
                background: n.gender === "L" ? "#e3f2fd" : "#fce4ec",
              }}
            >
              <strong style={{ display: "block", fontSize: 13 }}>{n.name}</strong>
              <span style={{ display: "block", fontSize: 11 }}>{n.nasab || "\u00a0"}</span>
              <span style={{ fontSize: 11, color: statusColor[n.status] }}>{statusLabel[n.status]}</span>
            </Link>
          ))}
        </div>
      </div>
      <p style={{ fontSize: 12 }}>Garis lurus: orang tua ke anak. Garis putus-putus: pasangan.</p>
    </main>
  );
}
