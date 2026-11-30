"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { PhotoField } from "@/components/ui/PhotoField";
import { Alert } from "@/components/ui/primitives";
import { blockingCandidates, mapRelationError, type DuplicateCandidateView } from "@/lib/relation-form";

export interface PersonFormInitial {
  fullName?: string;
  gender?: "L" | "P";
  birthDate?: string;
  deathDate?: string;
  phone?: string;
  notes?: string;
  familyId?: string;
}

interface Props {
  url: string;
  method: "POST" | "PATCH";
  relationType?: "parent" | "sibling" | "child";
  initial?: PersonFormInitial;
  fixedGender?: "L" | "P";
  withEmail?: boolean;
  withFamily?: boolean;
  submitLabel: string;
  redirectTo?: string;
  /** Edit mode: id and file name of the current photo. */
  personId?: string;
  currentPhoto?: string | null;
}

async function errorOf(res: Response) {
  return (await res.json().catch(() => null))?.error ?? "Terjadi kesalahan";
}

export function PersonForm({
  url, method, relationType, initial, fixedGender, withEmail, withFamily, submitLabel, redirectTo, personId, currentPhoto,
}: Props) {
  const router = useRouter();
  const uid = useId();
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<{ text: string; personId: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  // Duplicate flow for new tree roots and renames (no relationType): ask the father's name, then confirm.
  const [dups, setDups] = useState<DuplicateCandidateView[] | null>(null);
  const [fatherName, setFatherName] = useState("");
  const [confirmNew, setConfirmNew] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const id = (n: string) => `${uid}-${n}`;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setError(null);
    setWarning(null);
    setSaved(false);
    setBusy(true);
    try {
      const f = new FormData(form);
      const file = f.get("photo");
      const photo = file instanceof File && file.size > 0 ? file : null;
      const removePhoto = f.get("removePhoto") === "on";
      const person: Record<string, string> = {};
      for (const [k, v] of f.entries()) {
        if (k !== "removePhoto" && typeof v === "string" && v !== "") person[k] = v;
      }
      if (fixedGender) person.gender = fixedGender;
      // New roots and renames both run the duplicate check (the server only asks when the name changes).
      const body = relationType
        ? { type: relationType, person }
        : { ...person, ...(fatherName.trim() ? { fatherName: fatherName.trim() } : {}), ...(confirmNew ? { confirmNew: true } : {}) };
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) {
        const view = mapRelationError(res.status, await res.json().catch(() => null));
        if (view.type === "duplicates") {
          setDups(view.candidates);
          setConfirmNew(false);
          setError(null);
        } else {
          setError(view.message);
        }
        return;
      }
      const result = (await res.json().catch(() => null)) as { id?: string } | null;
      const targetId = result?.id ?? personId;

      // The person is already saved at this point: a photo failure must never lose it.
      let photoError: string | null = null;
      if (targetId && (photo || (removePhoto && personId))) {
        try {
          const pres = photo
            ? await fetch(`/api/persons/${targetId}/photo`, { method: "POST", body: (() => { const d = new FormData(); d.set("photo", photo); return d; })() })
            : await fetch(`/api/persons/${targetId}/photo`, { method: "DELETE" });
          if (!pres.ok) photoError = await errorOf(pres);
        } catch {
          photoError = "Koneksi terputus saat mengunggah foto";
        }
      }

      if (photoError && targetId) {
        setWarning({ text: `Data tersimpan, tetapi foto belum berhasil disimpan: ${photoError}.`, personId: targetId });
        router.refresh();
        return;
      }
      if (redirectTo) {
        router.push(redirectTo);
        return;
      }
      if (relationType) {
        form.reset();
        setResetKey((k) => k + 1);
      }
      setSaved(true);
      router.refresh();
    } catch {
      setError("Koneksi terputus. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="form-grid">
      <fieldset className="form-section">
        <legend>Data diri</legend>
        <div className="field">
          <label className="field-label" htmlFor={id("fullName")}>Nama lengkap</label>
          <input id={id("fullName")} name="fullName" className="input" required defaultValue={initial?.fullName} autoComplete="off" />
        </div>
        <div className="form-cols">
          {!fixedGender && (
            <div className="field">
              <label className="field-label" htmlFor={id("gender")}>Jenis kelamin</label>
              <select id={id("gender")} name="gender" className="input" required defaultValue={initial?.gender ?? ""}>
                <option value="" disabled>Pilih</option>
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </select>
            </div>
          )}
          <div className="field">
            <label className="field-label" htmlFor={id("birthDate")}>Tanggal lahir</label>
            <input id={id("birthDate")} name="birthDate" type="date" className="input" defaultValue={initial?.birthDate} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor={id("deathDate")}>Tanggal wafat</label>
            <input id={id("deathDate")} name="deathDate" type="date" className="input" defaultValue={initial?.deathDate} />
          </div>
        </div>
        <PhotoField key={`${resetKey}-${currentPhoto ?? ""}`} name={initial?.fullName ?? ""} personId={personId} currentPhoto={currentPhoto} />
      </fieldset>

      <fieldset className="form-section">
        <legend>Kontak dan catatan</legend>
        <div className="field">
          <label className="field-label" htmlFor={id("phone")}>Telepon</label>
          <input id={id("phone")} name="phone" type="tel" className="input" defaultValue={initial?.phone} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={id("notes")}>Catatan</label>
          <textarea id={id("notes")} name="notes" className="input" defaultValue={initial?.notes} />
        </div>
        {withFamily && (
          <div className="field">
            <label className="field-label" htmlFor={id("familyId")}>ID keluarga</label>
            <input id={id("familyId")} name="familyId" className="input" defaultValue={initial?.familyId} />
            <span className="field-hint">Salin dari halaman Administrasi atau Keluarga.</span>
          </div>
        )}
        {withEmail && (
          <div className="field">
            <label className="field-label" htmlFor={id("email")}>Email (opsional)</label>
            <input id={id("email")} name="email" type="email" className="input" autoComplete="off" />
            <span className="field-hint">Jika diisi, orang ini akan menerima email untuk mengatur kata sandi dan dapat masuk.</span>
          </div>
        )}
      </fieldset>

      {dups && blockingCandidates(dups).length > 0 && (
        <section className="duplicate-box stack" aria-live="polite" style={{ gap: "0.5rem" }}>
          <Alert tone="warning">Sudah ada orang dengan nama ini. Siapa nama ayahnya? Nama yang sama bisa jadi orang yang berbeda.</Alert>
          <div className="field">
            <label className="field-label" htmlFor={id("fatherName")}>Nama ayah</label>
            <input id={id("fatherName")} className="input" autoComplete="off" value={fatherName} onChange={(e) => { setFatherName(e.target.value); setConfirmNew(false); }} />
            <span className="field-hint">Isi lalu tekan Simpan lagi untuk memeriksa ulang.</span>
          </div>
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {dups.map((c) => (
              <li key={c.id}>
                <Link href={`/orang/${c.id}`}>{c.fullName}</Link> <span className="muted">{c.nasab}{c.birthYear ? `, lahir ${c.birthYear}` : ""}{c.match === "match" ? " (nama ayah cocok)" : c.match === "different" ? " (ayah berbeda)" : ""}</span>
              </li>
            ))}
          </ul>
          <label className="check-row">
            <input type="checkbox" checked={confirmNew} onChange={(e) => setConfirmNew(e.target.checked)} /> Bukan, ini orang baru
          </label>
        </section>
      )}

      <div aria-live="polite" className="stack" style={{ gap: "0.5rem" }}>
        {error && <Alert tone="error">{error}</Alert>}
        {warning && (
          <Alert tone="warning">
            {warning.text} <Link href={`/orang/${warning.personId}`}>Buka halaman orang untuk mencoba lagi</Link>.
          </Alert>
        )}
        {saved && <Alert tone="success">Perubahan tersimpan.</Alert>}
      </div>
      <div className="form-actions">
        <Button type="submit" pending={busy}>{busy ? "Menyimpan..." : submitLabel}</Button>
      </div>
    </form>
  );
}
