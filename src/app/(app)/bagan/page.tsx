import Link from "next/link";
import { FamilyChart } from "@/components/chart/FamilyChart";
import { EmptyState, PageHeader } from "@/components/ui/primitives";
import { buildChartLayout } from "@/lib/chart-data";
import { getActor } from "@/lib/services/common";
import { getWholeFamilyGraph } from "@/lib/tree";

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Whole family chart at full height. Superadmin may widen it with ?cakupan=semua. */
export default async function BaganPenuh({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const actor = await getActor();
  const scope = one(sp.cakupan) === "semua" && actor.role === "superadmin" ? "semua" : "saya";
  const whole = await getWholeFamilyGraph(actor, { scope: scope === "semua" ? "all" : "mine" });
  const layout = await buildChartLayout(actor, whole);
  return (
    <div className="stack">
      <PageHeader
        title="Bagan keluarga"
        subtitle={scope === "semua" ? "Semua orang (superadmin)." : "Seluruh kerabat sedarah Anda beserta pasangannya."}
        actions={
          actor.role === "superadmin" ? (
            <span className="no-print">
              <Link className="button button-secondary" href={scope === "semua" ? "/bagan" : "/bagan?cakupan=semua"}>
                {scope === "semua" ? "Hanya keluarga saya" : "Tampilkan semua orang"}
              </Link>
            </span>
          ) : undefined
        }
      />
      {layout.nodes.length === 0 ? (
        <EmptyState title="Bagan kosong">Belum ada data yang dapat ditampilkan.</EmptyState>
      ) : (
        <FamilyChart canSetEmail={actor.role !== "member"} layout={layout} actorPersonId={actor.personId} focusId={actor.personId} truncated={whole.truncated} height="calc(100vh - 14rem)" />
      )}
    </div>
  );
}
