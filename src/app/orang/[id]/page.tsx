import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { computeNasab } from "@/lib/nasab";
import { canAddRelation, canDeletePerson, canEditPerson, canSeeContact, canVerify, canViewPerson, kinshipOf } from "@/lib/policy";
import { getActor, loadLinks } from "@/lib/services/common";
import { DeleteButton, VerifyButtons } from "../actions";
import { PersonForm } from "../person-form";
import { MarriageForm } from "./marriage-form";

const statusLabel = { draft: "Draf", pending: "Menunggu verifikasi", verified: "Terverifikasi", rejected: "Ditolak" } as const;
const fmt = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

export default async function PersonDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor();
  const person = await prisma.person.findUnique({
    where: { id },
    include: {
      father: true,
      mother: true,
      fatherOf: true,
      motherOf: true,
      husbandIn: { include: { wife: true } },
      wifeIn: { include: { husband: true } },
    },
  });
  if (!person) notFound();
  const kin = kinshipOf(actor.personId, id, await loadLinks());
  if (!canViewPerson(actor, person, kin)) notFound();
  const showContact = canSeeContact(actor, person, kin);
  const nasab = computeNasab(person, person.father);
  const children = person.gender === "L" ? person.fatherOf : person.motherOf;
  const can = (r: "parent" | "sibling" | "child" | "spouse") => canAddRelation(actor, person, kin, r);
  const canEdit = canEditPerson(actor, person, kin);

  return (
    <main style={{ maxWidth: 640, margin: "2rem auto", padding: "0 1rem" }}>
      <p><Link href="/orang">Kembali</Link> | <Link href={`/bagan/${id}`}>Lihat bagan keluarga</Link></p>
      <h1>{person.fullName}</h1>
      {nasab && <p>Nasab: {person.fullName} {nasab}</p>}
      <p>Status: {statusLabel[person.status]}</p>
      <p>Jenis kelamin: {person.gender === "L" ? "Laki-laki" : "Perempuan"}</p>
      {person.birthDate && <p>Lahir: {fmt(person.birthDate)}</p>}
      {person.deathDate && <p>Wafat: {fmt(person.deathDate)}</p>}
      {showContact && person.phone && <p>Telepon: {person.phone}</p>}
      {showContact && person.notes && <p>Catatan: {person.notes}</p>}
      <p>
        Ayah: {person.father ? <Link href={`/orang/${person.father.id}`}>{person.father.fullName}</Link> : "-"}
        {" | "}
        Ibu: {person.mother ? <Link href={`/orang/${person.mother.id}`}>{person.mother.fullName}</Link> : "-"}
      </p>
      <h2>Anak</h2>
      <ul>{children.map((c) => <li key={c.id}><Link href={`/orang/${c.id}`}>{c.fullName}</Link></li>)}</ul>
      {children.length === 0 && <p>-</p>}
      <h2>Pasangan</h2>
      <ul>
        {person.husbandIn.map((m) => <li key={m.id}><Link href={`/orang/${m.wife.id}`}>{m.wife.fullName}</Link></li>)}
        {person.wifeIn.map((m) => <li key={m.id}><Link href={`/orang/${m.husband.id}`}>{m.husband.fullName}</Link></li>)}
      </ul>

      {person.status === "pending" && canVerify(actor, person, kin) && <p><VerifyButtons personId={id} /></p>}
      {canDeletePerson(actor, person) && <p><DeleteButton personId={id} /></p>}

      {canEdit && (
        <details>
          <summary>Ubah data</summary>
          <PersonForm
            url={`/api/persons/${id}`}
            method="PATCH"
            submitLabel="Simpan perubahan"
            withFamily={actor.role !== "member"}
            initial={{
              fullName: person.fullName,
              gender: person.gender,
              birthDate: fmt(person.birthDate),
              deathDate: fmt(person.deathDate),
              phone: person.phone ?? "",
              notes: person.notes ?? "",
              familyId: person.familyId ?? "",
            }}
          />
        </details>
      )}
      {can("parent") && !person.fatherId && (
        <details>
          <summary>Tambah ayah</summary>
          <PersonForm url={`/api/persons/${id}/relations`} method="POST" relationType="parent" fixedGender="L" submitLabel="Tambah ayah" />
        </details>
      )}
      {can("parent") && !person.motherId && (
        <details>
          <summary>Tambah ibu</summary>
          <PersonForm url={`/api/persons/${id}/relations`} method="POST" relationType="parent" fixedGender="P" submitLabel="Tambah ibu" />
        </details>
      )}
      {can("sibling") && (
        <details>
          <summary>Tambah saudara</summary>
          <PersonForm url={`/api/persons/${id}/relations`} method="POST" relationType="sibling" submitLabel="Tambah saudara" />
        </details>
      )}
      {can("spouse") && (
        <details>
          <summary>Tambah pasangan (pernikahan)</summary>
          <MarriageForm personId={id} />
        </details>
      )}
      {can("child") && (
        <details>
          <summary>Tambah anak</summary>
          <PersonForm url={`/api/persons/${id}/relations`} method="POST" relationType="child" submitLabel="Tambah anak" />
        </details>
      )}
    </main>
  );
}
