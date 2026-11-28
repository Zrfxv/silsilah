import Link from "next/link";
import { redirect } from "next/navigation";
import { getActor } from "@/lib/services/common";
import { PersonForm } from "../person-form";

export default async function NewPerson() {
  const actor = await getActor();
  if (actor.role === "member") redirect("/orang");
  return (
    <main style={{ maxWidth: 560, margin: "2rem auto", padding: "0 1rem" }}>
      <p><Link href="/orang">Kembali</Link></p>
      <h1>Tambah Orang</h1>
      <PersonForm url="/api/persons" method="POST" withEmail withFamily submitLabel="Simpan" redirectTo="/orang" />
    </main>
  );
}
