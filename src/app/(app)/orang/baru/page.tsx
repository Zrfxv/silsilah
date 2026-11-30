import { redirect } from "next/navigation";
import { Breadcrumb, Card, PageHeader } from "@/components/ui/primitives";
import { getActor } from "@/lib/services/common";
import { PersonForm } from "../person-form";

export default async function NewPerson() {
  const actor = await getActor();
  if (actor.role === "member") redirect("/orang");
  return (
    <div className="container-narrow stack" style={{ margin: "0 auto" }}>
      <Breadcrumb links={[{ href: "/orang", label: "Daftar orang" }]} />
      <PageHeader title="Akar pohon baru (admin)" subtitle="Hanya untuk memulai pohon yang belum punya hubungan dengan orang lain. Penambahan biasa dilakukan dari bagan: buka bagan, tekan orangnya, lalu pilih Tambah ayah, ibu, pasangan, anak, atau saudara." />
      <Card>
        <PersonForm url="/api/persons" method="POST" withEmail withFamily submitLabel="Simpan" redirectTo="/orang" />
      </Card>
    </div>
  );
}
