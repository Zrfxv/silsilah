import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/ui/Avatar";
import { Alert, Breadcrumb, Card, LinkButton, StatusBadge } from "@/components/ui/primitives";
import { computeNasab } from "@/lib/nasab";
import { canAddRelation, canDeletePerson, canEditPerson, canSeeContact, canVerify } from "@/lib/policy";
import { getActor } from "@/lib/services/common";
import { getPersonDetail } from "@/lib/services/persons";
import { formatDate as fmt, genderLabel } from "@/lib/ui";
import { DeleteButton, VerifyButtons } from "../actions";
import { PersonForm } from "../person-form";
import { MarriageForm } from "./marriage-form";

type Rel = { id: string; fullName: string; photo?: string | null };

function RelationCard({ label, person }: { label?: string; person: Rel }) {
  return (
    <Link href={`/orang/${person.id}`} className="relation-card">
      <Avatar id={person.id} name={person.fullName} photo={person.photo} />
      <span>
        {label && <span className="relation-label">{label}</span>}
        <span className="person-name">{person.fullName}</span>
      </span>
    </Link>
  );
}

function Disclosure({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="disclosure">
      <summary>{title}</summary>
      <div className="disclosure-body">{children}</div>
    </details>
  );
}

export default async function PersonDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor();
  const detail = await getPersonDetail(actor, id);
  if (!detail) notFound();
  const { person, kin, father, mother, children, spouses } = detail;
  const showContact = canSeeContact(actor, person, kin);
  const nasab = computeNasab(person, father);
  const can = (r: "parent" | "sibling" | "child" | "spouse") => canAddRelation(actor, person, kin, r);
  const canEdit = canEditPerson(actor, person, kin);
  const canVerifyNow = person.status === "pending" && canVerify(actor, person, kin);

  return (
    <div className="container-mid stack" style={{ margin: "0 auto" }}>
      <Breadcrumb links={[{ href: "/orang", label: "Daftar orang" }]} />

      <Card>
        <div className="profile">
          <Avatar id={person.id} name={person.fullName} photo={person.photo} size="xl" />
          <div>
            <h1 className="profile-name">{person.fullName}</h1>
            {nasab && <p className="muted" style={{ margin: "0.25rem 0 0.5rem" }}>{nasab}</p>}
            <div className="button-row">
              <StatusBadge status={person.status} />
              <LinkButton href={`/bagan/${id}`} variant="secondary" small>Lihat bagan keluarga</LinkButton>
            </div>
          </div>
        </div>
        {(canVerifyNow || canDeletePerson(actor, person)) && (
          <div className="button-row no-print" style={{ marginTop: "1rem" }}>
            {canVerifyNow && <VerifyButtons personId={id} />}
            {canDeletePerson(actor, person) && <DeleteButton personId={id} />}
          </div>
        )}
      </Card>

      <Card title="Data diri">
        <dl className="def-list">
          <div><dt>Jenis kelamin</dt><dd>{genderLabel(person.gender)}</dd></div>
          <div><dt>Tanggal lahir</dt><dd>{fmt(person.birthDate) || "-"}</dd></div>
          <div><dt>Tanggal wafat</dt><dd>{fmt(person.deathDate) || "-"}</dd></div>
          {showContact && <div><dt>Telepon</dt><dd>{person.phone || "-"}</dd></div>}
          {showContact && <div><dt>Catatan</dt><dd>{person.notes || "-"}</dd></div>}
        </dl>
      </Card>

      <Card title="Orang tua">
        {father || mother ? (
          <div className="relation-grid">
            {father && <RelationCard label="Ayah" person={father} />}
            {mother && <RelationCard label="Ibu" person={mother} />}
          </div>
        ) : (
          <p className="muted" style={{ margin: 0 }}>Belum ada data orang tua.</p>
        )}
      </Card>

      <Card title="Pasangan">
        {spouses.length ? (
          <div className="relation-grid">
            {spouses.map((s) => <RelationCard key={s.marriageId} person={s.person} />)}
          </div>
        ) : (
          <p className="muted" style={{ margin: 0 }}>Belum ada data pasangan.</p>
        )}
      </Card>

      <Card title="Anak">
        {children.length ? (
          <div className="relation-grid">
            {children.map((c) => <RelationCard key={c.id} person={c} />)}
          </div>
        ) : (
          <p className="muted" style={{ margin: 0 }}>Belum ada data anak.</p>
        )}
      </Card>

      <div className="no-print">
        {canEdit && (
          <Disclosure title="Ubah data dan foto">
            {person.status === "verified" && actor.role !== "superadmin" && (
              <Alert tone="info">Perubahan pada data yang sudah terverifikasi akan mengembalikannya ke status menunggu verifikasi.</Alert>
            )}
            <div style={{ marginTop: "1rem" }}>
              <PersonForm
                url={`/api/persons/${id}`}
                method="PATCH"
                submitLabel="Simpan perubahan"
                withFamily={actor.role !== "member"}
                personId={id}
                currentPhoto={person.photo}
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
            </div>
          </Disclosure>
        )}
        {can("parent") && !person.fatherId && (
          <Disclosure title="Tambah ayah">
            <PersonForm url={`/api/persons/${id}/relations`} method="POST" relationType="parent" fixedGender="L" submitLabel="Tambah ayah" />
          </Disclosure>
        )}
        {can("parent") && !person.motherId && (
          <Disclosure title="Tambah ibu">
            <PersonForm url={`/api/persons/${id}/relations`} method="POST" relationType="parent" fixedGender="P" submitLabel="Tambah ibu" />
          </Disclosure>
        )}
        {can("sibling") && (
          <Disclosure title="Tambah saudara">
            <PersonForm url={`/api/persons/${id}/relations`} method="POST" relationType="sibling" submitLabel="Tambah saudara" />
          </Disclosure>
        )}
        {can("spouse") && (
          <Disclosure title="Tambah pasangan (pernikahan)">
            <MarriageForm personId={id} />
          </Disclosure>
        )}
        {can("child") && (
          <Disclosure title="Tambah anak">
            <PersonForm url={`/api/persons/${id}/relations`} method="POST" relationType="child" submitLabel="Tambah anak" />
          </Disclosure>
        )}
      </div>
    </div>
  );
}
