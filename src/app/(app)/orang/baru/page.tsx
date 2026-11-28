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
      <PageHeader title="Tambah Orang" subtitle="Isi data dasar. Foto dapat ditambahkan sekarang atau nanti." />
      <Card>
        <PersonForm url="/api/persons" method="POST" withEmail withFamily submitLabel="Simpan" redirectTo="/orang" />
      </Card>
    </div>
  );
}
